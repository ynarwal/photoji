import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addEvent, creditsOf, eventSession, packSession, checkoutDone, planOf, quiet, sendWebhook } from "./stripe-events";
import { clearStudios, DAY, FakeStripe, moveTime, says, startStudio, studioOf, wholeSeconds, type FakeSubscription } from "./studio-stripe";

let stripe: FakeStripe;
let logs: ReturnType<typeof quiet>;

beforeEach(async () => {
  await clearStudios();
  stripe = new FakeStripe();
  logs = quiet();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await clearStudios();
});

const paymentsOf = async (subscriptionId: string) => (await env.DB.prepare("SELECT payment_intent, is_first, taken_back_at IS NOT NULL AS taken_back FROM studio_payments WHERE subscription_id = ? ORDER BY paid_at").bind(subscriptionId).all()).results;

async function sendAll(bodies: string[]): Promise<number[]> {
  const answers = [];
  for (const body of bodies) answers.push(await sendWebhook(body));
  return answers;
}

function orders<Item>(items: Item[]): Item[][] {
  if (items.length < 2) return [items];
  return items.flatMap((item, index) => orders(items.filter((_, other) => other !== index)).map((rest) => [item, ...rest]));
}

describe("a new subscription", () => {
  const firstMessages = (subscription: FakeSubscription) => [says.created(subscription), says.changed(subscription), says.invoice("paid", subscription), says.checkoutDone(subscription)];

  it("starts the studio whatever order its messages come in, and however often", async () => {
    for (const [round, order] of orders([0, 1, 2, 3]).entries()) {
      const email = `order-${round}@example.com`;
      const subscription = stripe.subscribe(`order${round}`, email);
      const messages = firstMessages(subscription);
      expect(await sendAll([...order, ...order].map((index) => messages[index]!))).toEqual(Array(8).fill(204));
      expect(await studioOf(email)).toMatchObject({ state: "active", subscription_id: subscription.id, paid_until: subscription.periodEnd, works_until: subscription.periodEnd + 14 * DAY });
      expect(await paymentsOf(subscription.id)).toEqual([{ payment_intent: subscription.invoice.paymentIntent, is_first: 1, taken_back: 0 }]);
      expect(stripe.mailsTo(email)).toHaveLength(1);
    }
  });

  it("starts once when all its messages come at the same moment", async () => {
    const subscription = stripe.subscribe("together", "together@example.com");
    const answers = await Promise.all(firstMessages(subscription).map((body) => sendWebhook(body)));
    expect(answers.every((status) => status === 204 || status === 500)).toBe(true);
    expect(await studioOf("together@example.com")).toMatchObject({ state: "active" });
    expect(await paymentsOf(subscription.id)).toHaveLength(1);
    expect(stripe.mailsTo("together@example.com")).toHaveLength(1);
  });

  it("does nothing until the first payment is made", async () => {
    const subscription = stripe.subscribe("unpaid", "unpaid@example.com");
    subscription.status = "incomplete";
    expect(await sendWebhook(says.created(subscription))).toBe(204);
    expect(await studioOf("unpaid@example.com")).toMatchObject({ state: "none", works_until: 0 });
    subscription.status = "active";
    subscription.invoice.status = "open";
    expect(await sendWebhook(says.changed(subscription))).toBe(204);
    expect(await studioOf("unpaid@example.com")).toMatchObject({ state: "none", works_until: 0 });
  });

  it("asks Stripe for the shape of answer this version reads", async () => {
    const subscription = await startStudio(stripe, "shape", "shape@example.com");
    const read = vi.mocked(globalThis.fetch).mock.calls.find(([url]) => String(url).includes(subscription.id));
    expect(read?.[1]?.headers).toMatchObject({ "stripe-version": "2025-03-31.basil" });
    expect(stripe.callsTo("GET", "/v1/subscriptions")[0]?.sent).toEqual({ "expand[]": "latest_invoice.payments" });
  });

  it("answers 500 when Stripe can't be read, so the message comes again", async () => {
    const subscription = stripe.subscribe("down", "down@example.com");
    stripe.failing.add("GET /v1/subscriptions");
    expect(await sendWebhook(says.checkoutDone(subscription))).toBe(500);
    expect(await studioOf("down@example.com")).toMatchObject({ state: "none" });
    stripe.failing.clear();
    expect(await sendWebhook(says.checkoutDone(subscription))).toBe(204);
    expect(await studioOf("down@example.com")).toMatchObject({ state: "active" });
  });

  it.each([["no email", undefined], ["an empty one", ""], ["a malformed one", "secret-person at example.com"]])("answers 500 and logs what to look up when the message is ours but holds %s", async (_, hostEmail) => {
    const { host_email: _email, ...marks } = stripe.subscribe("nameless", "nameless@example.com").metadata;
    const subscription = { ...stripe.subscribe("nameless", "nameless@example.com"), metadata: hostEmail === undefined ? marks : { ...marks, host_email: hostEmail } };
    for (const say of [says.checkoutDone, says.created]) expect(await sendWebhook(say(subscription))).toBe(500);
    expect(stripe.calls).toEqual([]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM studios").first("n")).toBe(0);
    expect(logs.error).toHaveBeenCalledTimes(2);
    expect(logs.error).toHaveBeenCalledWith(expect.stringMatching(/evt_\w+ .*sub_nameless/));
    expect(JSON.stringify(logs.error.mock.calls)).not.toContain("secret-person");
  });

  it("needs no readable host once it knows whose subscription it is", async () => {
    const subscription = await startStudio(stripe, "known", "known@example.com");
    subscription.metadata.host_email = "broken";
    stripe.end(subscription);
    expect(await sendWebhook(says.deleted(subscription))).toBe(204);
    expect(await studioOf("known@example.com")).toMatchObject({ state: "ended" });
  });

  it("belongs to the email as it is signed in, whatever its case and spaces", async () => {
    expect(await sendWebhook(says.checkoutDone(stripe.subscribe("case", "  CASE@Example.COM ")))).toBe(204);
    expect(await studioOf("case@example.com")).toMatchObject({ state: "active" });
  });
});

describe("later messages", () => {
  it("moves the paid month on when a renewal is paid, in the old and the new shape of invoice", async () => {
    const subscription = await startStudio(stripe, "renews", "renews@example.com");
    for (const [month, say] of [[2, says.invoice], [3, says.oldInvoice]] as const) {
      stripe.renew(subscription, month);
      expect(await sendWebhook(say("paid", subscription))).toBe(204);
      expect(await studioOf("renews@example.com")).toMatchObject({ state: "active", paid_until: subscription.periodEnd });
    }
    expect((await paymentsOf(subscription.id)).map(({ is_first }) => is_first)).toEqual([1, 0, 0]);
    expect(stripe.mailsTo("renews@example.com")).toHaveLength(1);
  });

  it("doesn't count a new month as paid while its invoice isn't", async () => {
    const subscription = await startStudio(stripe, "draft", "draft@example.com");
    const firstMonth = subscription.periodEnd;
    stripe.renew(subscription, 2, "draft");
    expect(await sendWebhook(says.changed(subscription))).toBe(204);
    expect(await studioOf("draft@example.com")).toMatchObject({ state: "active", paid_until: firstMonth, works_until: firstMonth + 14 * DAY });
  });

  it("gives a failed payment 14 days from the end of the paid month, and no more for the next failure", async () => {
    const subscription = await startStudio(stripe, "late", "late@example.com");
    const firstMonth = subscription.periodEnd;
    moveTime(30 * DAY);
    stripe.renew(subscription, 2, "open");
    subscription.status = "past_due";
    expect(await sendAll([says.invoice("payment_failed", subscription), says.changed(subscription), says.invoice("payment_failed", subscription)])).toEqual([204, 204, 204]);
    expect(await studioOf("late@example.com")).toMatchObject({ state: "late", works_until: firstMonth + 14 * DAY });
    expect(stripe.mailsTo("late@example.com").map(({ subject }) => subject)).toEqual(["Your Studio plan has started", expect.stringContaining("Your Studio payment failed")]);
    subscription.status = "active";
    subscription.invoice.status = "paid";
    expect(await sendWebhook(says.invoice("paid", subscription))).toBe(204);
    expect(await studioOf("late@example.com")).toMatchObject({ state: "active", paid_until: subscription.periodEnd });
    expect(await sendWebhook(says.invoice("payment_failed", subscription))).toBe(204);
    expect(await studioOf("late@example.com")).toMatchObject({ state: "active" });
    expect(stripe.mailsTo("late@example.com")).toHaveLength(2);
  });

  it("ends the plan at Stripe too once the 14 days are over", async () => {
    const subscription = await startStudio(stripe, "overdue", "overdue@example.com");
    const firstMonth = subscription.periodEnd;
    moveTime(45 * DAY);
    stripe.renew(subscription, 2, "open");
    subscription.status = "past_due";
    expect(await sendWebhook(says.invoice("payment_failed", subscription))).toBe(204);
    expect(await studioOf("overdue@example.com")).toMatchObject({ state: "ended", why_ended: "unpaid", works_until: firstMonth + 14 * DAY });
    expect(stripe.callsTo("DELETE", `/v1/subscriptions/${subscription.id}`)).toHaveLength(1);
  });

  it("runs to the end of the paid month after cancelling, and carries on if the host changes their mind", async () => {
    const subscription = await startStudio(stripe, "cancels", "cancels@example.com");
    subscription.cancelAt = subscription.periodEnd;
    expect(await sendWebhook(says.changed(subscription))).toBe(204);
    expect(await studioOf("cancels@example.com")).toMatchObject({ state: "ending", works_until: subscription.periodEnd });
    subscription.cancelAt = null;
    expect(await sendWebhook(says.changed(subscription))).toBe(204);
    expect(await studioOf("cancels@example.com")).toMatchObject({ state: "active" });
    subscription.cancelAt = subscription.periodEnd;
    moveTime(30 * DAY + 60_000);
    stripe.end(subscription, "cancellation_requested", subscription.periodEnd);
    expect(await sendAll([says.deleted(subscription), says.changed(subscription), says.deleted(subscription)])).toEqual([204, 204, 204]);
    expect(await studioOf("cancels@example.com")).toMatchObject({ state: "ended", why_ended: "cancelled", works_until: subscription.periodEnd, check_at: null });
    expect(stripe.mailsTo("cancels@example.com")).toHaveLength(2);
  });

  it("keeps a new subscription when an old one's last messages come late", async () => {
    const old = await startStudio(stripe, "first", "again@example.com");
    stripe.end(old);
    await sendWebhook(says.deleted(old));
    const next = await startStudio(stripe, "second", "again@example.com");
    expect(await sendAll([says.deleted(old), says.changed(old), says.invoice("payment_failed", old), says.checkoutDone(old)])).toEqual([204, 204, 204, 204]);
    expect(await studioOf("again@example.com")).toMatchObject({ state: "active", subscription_id: next.id });
    expect(stripe.callsTo("DELETE", "/v1/subscriptions")).toEqual([]);
  });

  it("gives back and cancels a second subscription, and keeps the first", async () => {
    const first = await startStudio(stripe, "kept", "twice@example.com");
    const second = stripe.subscribe("extra", "twice@example.com");
    expect(await sendAll([says.checkoutDone(second), says.created(second), says.deleted(second)])).toEqual([204, 204, 204]);
    expect(await studioOf("twice@example.com")).toMatchObject({ state: "active", subscription_id: first.id });
    expect(stripe.refunded).toEqual(new Set(["pi_extra_1"]));
    expect(stripe.callsTo("DELETE", "/v1/subscriptions").map(({ path }) => path)).toEqual(["/v1/subscriptions/sub_extra"]);
    expect(await paymentsOf(second.id)).toEqual([]);
    expect(await sendWebhook(says.refunded("pi_extra_1"))).toBe(204);
    expect(await studioOf("twice@example.com")).toMatchObject({ state: "active" });
  });

  it("asks for the message again when a second subscription can't be given back", async () => {
    await startStudio(stripe, "kept2", "twice2@example.com");
    const second = stripe.subscribe("extra2", "twice2@example.com");
    stripe.failing.add("POST /v1/refunds");
    expect(await sendWebhook(says.checkoutDone(second))).toBe(500);
    expect(second.status).toBe("active");
  });
});

describe("money taken back", () => {
  it.each([["a refund", says.refunded], ["a lost dispute", says.disputed]])("ends the plan at once after %s, and cancels it at Stripe", async (name, say) => {
    const email = `${name.replaceAll(" ", "-")}@example.com`;
    const subscription = await startStudio(stripe, name.replaceAll(" ", ""), email);
    expect(await sendAll([say(subscription.invoice.paymentIntent), say(subscription.invoice.paymentIntent), says.deleted(subscription)])).toEqual([204, 204, 204]);
    const studio = await studioOf(email);
    expect(studio).toMatchObject({ state: "ended", why_ended: "refunded" });
    expect(studio!.works_until).toBeLessThanOrEqual(Date.now());
    expect(stripe.callsTo("DELETE", "/v1/subscriptions")).toHaveLength(1);
  });

  it("stops the plan even when Stripe can't be reached to cancel it", async () => {
    const subscription = await startStudio(stripe, "stuck", "stuck@example.com");
    stripe.failing.add("DELETE /v1/subscriptions");
    expect(await sendWebhook(says.refunded(subscription.invoice.paymentIntent))).toBe(500);
    const studio = await studioOf("stuck@example.com");
    expect(studio).toMatchObject({ state: "stopping", why_ended: "refunded" });
    expect(studio!.works_until).toBeLessThanOrEqual(Date.now());
    stripe.failing.clear();
    expect(await sendWebhook(says.refunded(subscription.invoice.paymentIntent))).toBe(204);
    expect(await studioOf("stuck@example.com")).toMatchObject({ state: "ended", why_ended: "refunded" });
  });

  it("never starts a plan whose payment was already refunded", async () => {
    const subscription = stripe.subscribe("early", "early@example.com");
    stripe.refunded.add(subscription.invoice.paymentIntent);
    expect(await sendAll([says.refunded(subscription.invoice.paymentIntent), says.checkoutDone(subscription)])).toEqual([204, 204]);
    expect(await studioOf("early@example.com")).toMatchObject({ state: "ended", why_ended: "refunded" });
    expect(subscription.status).toBe("canceled");
  });

  it("keeps the plan when an older month is refunded by hand, but not when one is lost to a dispute", async () => {
    const subscription = await startStudio(stripe, "older", "older@example.com");
    const firstPayment = subscription.invoice.paymentIntent;
    stripe.renew(subscription, 2);
    await sendWebhook(says.invoice("paid", subscription));
    expect(await sendWebhook(says.refunded(firstPayment))).toBe(204);
    expect(await sendWebhook(says.disputed(firstPayment, "won"))).toBe(204);
    expect(await studioOf("older@example.com")).toMatchObject({ state: "active" });
    expect(await sendWebhook(says.disputed(firstPayment))).toBe(204);
    expect(await studioOf("older@example.com")).toMatchObject({ state: "ended", why_ended: "refunded" });
  });
});

describe("other payments", () => {
  it("leaves another site's subscriptions, invoices and refunds alone", async () => {
    const theirs = stripe.subscribe("theirs", "theirs@example.com", { site: "everyone.camera" });
    expect(await sendAll([says.checkoutDone(theirs), says.created(theirs), says.changed(theirs), says.invoice("paid", theirs), says.oldInvoice("paid", theirs), says.deleted(theirs), says.refunded("pi_theirs_1")])).toEqual(Array(7).fill(204));
    expect(await studioOf("theirs@example.com")).toBeNull();
    expect(stripe.calls).toEqual([]);
    expect(logs.error).not.toHaveBeenCalled();
  });

  it("still takes payments for events and packs while a studio is running", async () => {
    const email = "mixed@example.com";
    const subscription = await startStudio(stripe, "mixed", email);
    const { id } = await addEvent(email);
    expect(await sendAll([checkoutDone(eventSession("mixed_event", id)), says.changed(subscription), checkoutDone(packSession("mixed_pack", email)), says.invoice("paid", subscription)])).toEqual([204, 204, 204, 204]);
    expect(await planOf(id)).toBe("paid");
    expect(await creditsOf(email)).toHaveLength(5);
    expect(await sendWebhook(says.refunded("pi_mixed_event"))).toBe(204);
    expect(await studioOf(email)).toMatchObject({ state: "active" });
  });

  it("reads the time a payment was made from Stripe", async () => {
    const paidAt = wholeSeconds(Date.now() - 3 * DAY);
    const subscription = await startStudio(stripe, "when", "when@example.com", paidAt);
    expect(await env.DB.prepare("SELECT paid_at FROM studio_payments WHERE subscription_id = ?").bind(subscription.id).first("paid_at")).toBe(paidAt);
  });
});
