import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addEvent, addPhotos, chargeRefunded, checkoutDone, creditsOf, disputeClosed, eventSession, ORIGIN, packSession, pageText, photosOf, planOf, post, quiet, refundsIn, sendWebhook, signIn, stubStripe,
} from "./stripe-events";

const DAY_MS = 86_400_000;
const PRICES = [["usd", "US", "$19", 1900], ["gbp", "GB", "£15", 1500], ["eur", "DE", "€17", 1700], ["aud", "AU", "A$29", 2900]] as const;

let logs: ReturnType<typeof quiet>;
beforeEach(() => {
  logs = quiet();
});
afterEach(() => vi.restoreAllMocks());

const expiryOf = (id: number) => env.DB.prepare("SELECT expires_at FROM events WHERE id = ?").bind(id).first<number>("expires_at");
const paymentRow = (name: string) =>
  env.DB.prepare("SELECT event_id, plan, amount, currency, applied, plan_before, returned_cents, refunded_at IS NOT NULL AS refunded FROM payments JOIN payment_refunds USING (stripe_session_id) WHERE stripe_session_id = ?").bind(`cs_${name}`).first();

describe("paying for an event", () => {
  it.each(PRICES)("shows and charges one price in %s", async (currency, country, shown, cents) => {
    const calls = stubStripe();
    const email = `price-${currency}@example.com`;
    const cookie = await signIn(email);
    const { id } = await addEvent(email);
    const page = await pageText(`/host/events/${id}`, cookie, country);
    expect(page).toContain(`Pay ${shown}`);
    expect(page.match(/action="\/host\/events\/\d+\/upgrade"/g)).toHaveLength(1);

    const res = await post(`/host/events/${id}/upgrade`, cookie, { currency });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://checkout.stripe.com/c/pay/cs_new");
    expect(calls[0]!.sent).toMatchObject({
      "line_items[0][price_data][unit_amount]": String(cents),
      "line_items[0][price_data][currency]": currency,
      "line_items[0][price_data][product_data][name]": "Photo event, up to 5,000 photos",
      success_url: `${ORIGIN}/host/events/${id}?checkout=done`,
      cancel_url: `${ORIGIN}/host/events/${id}`,
      client_reference_id: String(id),
    });
    expect(await planOf(id)).toBe("free");

    expect(await sendWebhook(checkoutDone(eventSession(`price_${currency}`, id, { amount: cents, currency })))).toBe(204);
    expect(await planOf(id)).toBe("paid");
    expect(await paymentRow(`price_${currency}`)).toEqual({ event_id: id, plan: "paid", amount: cents, currency, applied: 1, plan_before: "free", returned_cents: null, refunded: 0 });
  });

  it("refuses a currency we don't sell in, and an event that is already paid for", async () => {
    const calls = stubStripe();
    const cookie = await signIn("no-sale@example.com");
    const { id } = await addEvent("no-sale@example.com");
    expect((await post(`/host/events/${id}/upgrade`, cookie, { currency: "jpy" })).status).toBe(400);
    for (const plan of ["paid", "guests_25", "guests_500", "before_pricing"]) {
      const { id } = await addEvent("no-sale@example.com", { plan });
      const refused = await post(`/host/events/${id}/upgrade`, cookie, { currency: "usd" });
      expect(refused.status, plan).toBe(400);
      expect(await refused.text()).toBe("This event is already paid for.");
    }
    expect(calls).toEqual([]);
  });

  it("keeps a paid event for 90 days, and keeps a later date it already had", async () => {
    stubStripe();
    const soon = await addEvent("kept-90@example.com");
    const late = await addEvent("kept-late@example.com", { expires_at: Date.now() + 300 * DAY_MS });
    await sendWebhook(checkoutDone(eventSession("kept_90", soon.id)));
    await sendWebhook(checkoutDone(eventSession("kept_late", late.id)));
    expect(Math.round(((await expiryOf(soon.id))! - Date.now()) / DAY_MS)).toBe(90);
    expect(Math.round(((await expiryOf(late.id))! - Date.now()) / DAY_MS)).toBe(300);
  });

  it("waits for a slow payment to clear", async () => {
    stubStripe();
    const { id } = await addEvent("slow@example.com");
    const session = eventSession("slow", id);
    expect(await sendWebhook(checkoutDone({ ...session, payment_status: "unpaid" }))).toBe(204);
    expect(await sendWebhook(checkoutDone({ ...session, payment_status: "unpaid" }, "checkout.session.async_payment_failed"))).toBe(204);
    expect(await planOf(id)).toBe("free");
    expect(await sendWebhook(checkoutDone(session, "checkout.session.async_payment_succeeded"))).toBe(204);
    expect(await planOf(id)).toBe("paid");
  });
});

describe("a payment Stripe reports more than once", () => {
  it("upgrades once and gives nothing back", async () => {
    const calls = stubStripe();
    const { id } = await addEvent("repeat@example.com");
    const body = checkoutDone(eventSession("repeat", id));
    expect(await sendWebhook(body)).toBe(204);
    const before = await env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(id).first();
    expect(await sendWebhook(body)).toBe(204);
    await Promise.all([sendWebhook(body), sendWebhook(body)]);
    expect(await env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(id).first()).toEqual(before);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM payments WHERE event_id = ?").bind(id).first("n")).toBe(1);
    expect(calls).toEqual([]);
  });

  it("doesn't upgrade again after the refund", async () => {
    const calls = stubStripe();
    const { id } = await addEvent("late-repeat@example.com");
    const body = checkoutDone(eventSession("late_repeat", id));
    await sendWebhook(body);
    await sendWebhook(chargeRefunded("late_repeat"));
    expect(await planOf(id)).toBe("free");
    expect(await sendWebhook(body)).toBe(204);
    expect(await planOf(id)).toBe("free");
    expect(calls).toEqual([]);
  });
});

describe("a payment that bought nothing", () => {
  it("gives back a second payment for the same event in full, once", async () => {
    const calls = stubStripe();
    const { id } = await addEvent("twice@example.com");
    await sendWebhook(checkoutDone(eventSession("twice_a", id)));
    const second = checkoutDone(eventSession("twice_b", id, { amount: 1500, currency: "gbp" }));
    expect(await sendWebhook(second)).toBe(204);
    expect(await sendWebhook(second)).toBe(204);
    expect(refundsIn(calls).map(({ sent }) => sent)).toEqual([{ payment_intent: "pi_twice_b", reason: "requested_by_customer" }]);
    expect(await planOf(id)).toBe("paid");
    expect(await paymentRow("twice_b")).toMatchObject({ applied: 0, returned_cents: 1500 });
    expect(logs.log).toHaveBeenCalledWith(`payment cs_twice_b of £15 for event ${id} bought nothing, so it was refunded`);
  });

  it("never lets the payment given back pay for the event after the first is refunded too", async () => {
    stubStripe();
    const { id } = await addEvent("both-back@example.com");
    const second = checkoutDone(eventSession("both_b", id));
    await sendWebhook(checkoutDone(eventSession("both_a", id)));
    await sendWebhook(second);
    await sendWebhook(chargeRefunded("both_a"));
    expect(await planOf(id)).toBe("free");
    expect(await sendWebhook(second)).toBe(204);
    expect(await planOf(id)).toBe("free");
  });

  it("gives back a payment for a deleted event", async () => {
    const calls = stubStripe();
    expect(await sendWebhook(checkoutDone(eventSession("gone", 987_654)))).toBe(204);
    expect(refundsIn(calls).map(({ sent }) => sent.payment_intent)).toEqual(["pi_gone"]);
  });

  it("tries again when Stripe doesn't make the refund, and takes already refunded as done", async () => {
    const { id } = await addEvent("refund-fails@example.com");
    stubStripe();
    await sendWebhook(checkoutDone(eventSession("fails_a", id)));
    const second = checkoutDone(eventSession("fails_b", id));
    stubStripe({ refund: () => Response.json({ error: { type: "api_error" } }, { status: 500 }) });
    expect(await sendWebhook(second)).toBe(500);
    expect(await paymentRow("fails_b")).toMatchObject({ returned_cents: null });
    stubStripe({ refund: () => Response.json({ error: { code: "charge_already_refunded" } }, { status: 400 }) });
    expect(await sendWebhook(second)).toBe(204);
    expect(await paymentRow("fails_b")).toMatchObject({ returned_cents: 1900 });
  });

  it("says so when Stripe names no payment to refund", async () => {
    const calls = stubStripe();
    expect(await sendWebhook(checkoutDone({ ...eventSession("nameless", 987_654), payment_intent: null }))).toBe(204);
    expect(calls).toEqual([]);
    expect(logs.error).toHaveBeenCalledWith("payment cs_nameless of $19 for event 987654 bought nothing, and Stripe named no payment to refund, so refund it by hand");
  });
});

describe("a payment refunded or lost to a dispute", () => {
  it.each([["a refund", chargeRefunded], ["a lost dispute", disputeClosed]])("takes the event back to free after %s, and keeps every photo for a free event's 30 days", async (_, takenBack) => {
    stubStripe();
    const name = `back_${takenBack.name}`;
    const { id } = await addEvent(`${name}@example.com`);
    await sendWebhook(checkoutDone(eventSession(name, id)));
    await addPhotos(id, 900);
    expect(await expiryOf(id)).toBeGreaterThan(Date.now() + 89 * 86_400_000);
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    expect(await sendWebhook(takenBack(name))).toBe(204);
    expect(await planOf(id)).toBe("free");
    expect(await photosOf(id)).toBe(900);
    expect(await expiryOf(id)).toBe(Date.now() + 30 * 86_400_000);
    expect(await paymentRow(name)).toMatchObject({ refunded: 1 });
  });

  it("does nothing for a partial refund, or a dispute that is won or still open", async () => {
    stubStripe();
    const { id } = await addEvent("partial@example.com");
    await sendWebhook(checkoutDone(eventSession("partial", id)));
    expect(await sendWebhook(chargeRefunded("partial", { isFull: false }))).toBe(204);
    for (const status of ["won", "needs_response", "warning_closed"]) expect(await sendWebhook(disputeClosed("partial", status))).toBe(204);
    expect(await planOf(id)).toBe("paid");
  });

  it("buys nothing when Stripe tells us of the refund before the payment", async () => {
    const { id } = await addEvent("out-of-order@example.com");
    const session = eventSession("out_of_order", id);
    const calls = stubStripe({ sessions: [session] });
    expect(await sendWebhook(chargeRefunded("out_of_order"))).toBe(204);
    expect(await sendWebhook(checkoutDone(session))).toBe(204);
    expect(await planOf(id)).toBe("free");
    expect(refundsIn(calls)).toEqual([]);
  });

  it("adds no events when Stripe tells us of a pack's refund before the payment", async () => {
    const email = "pack-out-of-order@example.com";
    const session = packSession("pack_out_of_order", email);
    stubStripe({ sessions: [session] });
    expect(await sendWebhook(disputeClosed("pack_out_of_order"))).toBe(204);
    expect(await sendWebhook(checkoutDone(session))).toBe(204);
    expect(await creditsOf(email)).toEqual([]);
  });

  it("can be paid for again", async () => {
    stubStripe();
    const { id } = await addEvent("again@example.com");
    await sendWebhook(checkoutDone(eventSession("again_a", id)));
    await sendWebhook(chargeRefunded("again_a"));
    await sendWebhook(checkoutDone(eventSession("again_b", id)));
    expect(await planOf(id)).toBe("paid");
  });
});
