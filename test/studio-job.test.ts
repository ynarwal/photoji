import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plans } from "../src/features/plans";
import { addEvent, quiet, sendWebhook } from "./stripe-events";
import { clearStudios, DAY, FakeStripe, moveTime, says, startStudio, studioOf, visit } from "./studio-stripe";

let stripe: FakeStripe;

beforeEach(async () => {
  await clearStudios();
  stripe = new FakeStripe();
  quiet();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await clearStudios();
});

const runJob = () => plans.everyFiveMinutes!(env);
const goTo = (time: number) => moveTime(time - Date.now());
const subjectsTo = (email: string) => stripe.mailsTo(email).map(({ subject }) => subject);

describe("when no message comes after the first", () => {
  it("asks Stripe nothing while the paid month runs", async () => {
    await startStudio(stripe, "quiet", "quiet@example.com");
    const before = stripe.calls.length;
    moveTime(29 * DAY);
    await runJob();
    expect(stripe.calls).toHaveLength(before);
  });

  it("notices a renewal", async () => {
    const subscription = await startStudio(stripe, "renewed", "renewed@example.com");
    goTo(subscription.periodEnd + 1000);
    stripe.renew(subscription, 2);
    await runJob();
    expect(await studioOf("renewed@example.com")).toMatchObject({ state: "active", paid_until: subscription.periodEnd, check_at: subscription.periodEnd });
  });

  it("asks once an hour while the renewal's invoice isn't paid yet", async () => {
    const subscription = await startStudio(stripe, "hourly", "hourly@example.com");
    goTo(subscription.periodEnd + 1000);
    stripe.renew(subscription, 2, "draft");
    await runJob();
    const asked = stripe.calls.length;
    moveTime(5 * 60_000);
    await runJob();
    expect(stripe.calls).toHaveLength(asked);
    subscription.invoice.status = "paid";
    moveTime(60 * 60_000);
    await runJob();
    expect(await studioOf("hourly@example.com")).toMatchObject({ state: "active", paid_until: subscription.periodEnd });
  });

  it("notices a cancelled plan at the end of its month", async () => {
    const subscription = await startStudio(stripe, "gone", "gone@example.com");
    goTo(subscription.periodEnd + 1000);
    stripe.end(subscription, "cancellation_requested", subscription.periodEnd);
    await runJob();
    expect(await studioOf("gone@example.com")).toMatchObject({ state: "ended", why_ended: "cancelled" });
  });

  it("warns about a failed payment, then ends the plan 14 days on and cancels it at Stripe", async () => {
    const email = "failing@example.com";
    const subscription = await startStudio(stripe, "failing", email);
    const firstMonth = subscription.periodEnd;
    goTo(firstMonth + 1000);
    stripe.renew(subscription, 2, "open");
    subscription.status = "past_due";
    await runJob();
    expect(await studioOf(email)).toMatchObject({ state: "late", works_until: firstMonth + 14 * DAY });
    goTo(firstMonth + 14 * DAY + 1000);
    await runJob();
    expect(await studioOf(email)).toMatchObject({ state: "ended", why_ended: "unpaid", works_until: firstMonth + 14 * DAY });
    expect(subscription.status).toBe("canceled");
    expect(subjectsTo(email)).toEqual(["Your Studio plan has started", expect.stringContaining("payment failed"), expect.stringContaining("has ended")]);
  });
});

describe("when Stripe can't be reached either", () => {
  it("ends the plan by the date we hold, then cancels at Stripe once it answers", async () => {
    const subscription = await startStudio(stripe, "dark", "dark@example.com");
    const deadline = subscription.periodEnd + 14 * DAY;
    stripe.failing.add("GET /v1/subscriptions");
    goTo(subscription.periodEnd + 1000);
    await runJob();
    expect(await studioOf("dark@example.com")).toMatchObject({ state: "active", works_until: deadline });
    goTo(deadline + 1000);
    await runJob();
    expect(await studioOf("dark@example.com")).toMatchObject({ state: "stopping", why_ended: "unpaid", works_until: deadline });
    stripe.failing.clear();
    stripe.renew(subscription, 2, "open");
    subscription.status = "past_due";
    moveTime(61 * 60_000);
    await runJob();
    expect(await studioOf("dark@example.com")).toMatchObject({ state: "ended", why_ended: "unpaid", works_until: deadline });
    expect(subscription.status).toBe("canceled");
  });

  it("carries on with the other studios when one fails", async () => {
    const [first, second] = [await startStudio(stripe, "sick", "sick@example.com"), await startStudio(stripe, "well", "well@example.com")];
    goTo(second.periodEnd + 1000);
    stripe.renew(second, 2);
    stripe.failing.add(`GET /v1/subscriptions/${first.id}`);
    await runJob();
    expect(await studioOf("well@example.com")).toMatchObject({ paid_until: second.periodEnd });
  });

  it("reads the studio again when it changed while Stripe was answering", async () => {
    const subscription = await startStudio(stripe, "raced", "raced@example.com");
    const changed = says.changed(subscription);
    let isFirst = true;
    stripe.beforeAnswer = async (path) => {
      if (!isFirst || !path.includes("/subscriptions/")) return;
      isFirst = false;
      subscription.cancelAt = subscription.periodEnd;
      await env.DB.prepare("UPDATE studios SET version = version + 1 WHERE email = 'raced@example.com'").run();
    };
    const before = stripe.calls.length;
    expect(await sendWebhook(changed)).toBe(204);
    expect(stripe.callsTo("GET", "/v1/subscriptions").length).toBeGreaterThanOrEqual(2);
    expect(stripe.calls.length - before).toBe(2);
    expect(await studioOf("raced@example.com")).toMatchObject({ state: "ending" });
  });
});

describe("after a move to another Stripe account, which knows none of the old ids", () => {
  it("closes a plan that was stopping, so the host can start again", async () => {
    const email = "moved-stopping@example.com";
    const subscription = await startStudio(stripe, "movedstopping", email);
    stripe.failing.add("DELETE /v1/subscriptions");
    await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
    const stopped = await studioOf(email);
    expect(stopped).toMatchObject({ state: "stopping", why_ended: "refunded" });
    stripe.failing.clear();
    stripe.hasMovedAccount = true;
    moveTime(61 * 60_000);
    await runJob();
    expect(await studioOf(email)).toMatchObject({ state: "ended", why_ended: "refunded", works_until: stopped!.works_until, check_at: null });
    expect((await visit("/host/studio", email, { method: "POST" })).headers.get("location")).toMatch(/^https:\/\/checkout\.stripe\.com\//);
  });

  it("forgets an open payment page, so the host can open another", async () => {
    const email = "moved-page@example.com";
    await visit("/host/studio", email, { method: "POST" });
    stripe.hasMovedAccount = true;
    expect((await visit("/host/studio", email, { method: "POST" })).headers.get("location")).toBe("https://checkout.stripe.com/c/pay/cs_studio_2");
  });

  it("doesn't end a running plan early, but does end it on the date we hold", async () => {
    const email = "moved-running@example.com";
    const subscription = await startStudio(stripe, "movedrunning", email);
    const deadline = subscription.periodEnd + 14 * DAY;
    stripe.hasMovedAccount = true;
    expect(await sendWebhook(says.changed(subscription))).toBe(500);
    goTo(subscription.periodEnd + 1000);
    await runJob();
    expect(await studioOf(email)).toMatchObject({ state: "active", works_until: deadline });
    goTo(deadline + 1000);
    await runJob();
    expect(await studioOf(email)).toMatchObject({ state: "stopping", why_ended: "unpaid", works_until: deadline });
    moveTime(61 * 60_000);
    await runJob();
    expect(await studioOf(email)).toMatchObject({ state: "ended", why_ended: "unpaid", works_until: deadline });
    expect((await visit("/host/studio", email, { method: "POST" })).headers.get("location")).toMatch(/^https:\/\/checkout\.stripe\.com\//);
  });
});

describe("the emails", () => {
  it("about plans the job ended all go out in the same run", async () => {
    const emails = [1, 2, 3, 4, 5].map((n) => `ended-${n}@example.com`);
    for (const [n, email] of emails.entries()) stripe.end(await startStudio(stripe, `endedtogether${n}`, email));
    moveTime(30 * DAY + 5000);
    const before = stripe.mails.length;
    await runJob();
    expect(stripe.mails.slice(before).map(({ to }) => to)).toEqual(emails);
  });

  it("go to the studio's own email, once, and are tried again after a failure", async () => {
    stripe.mailWorks = false;
    const subscription = await startStudio(stripe, "mail", "mail@example.com");
    expect(stripe.mails).toEqual([]);
    stripe.mailWorks = true;
    await runJob();
    await runJob();
    await sendWebhook(says.changed(subscription));
    expect(stripe.mails.map(({ to }) => to)).toEqual(["mail@example.com"]);
    expect(stripe.mails[0]!.text).toContain("Your first payment comes back in full if you ask within 14 days");
  });

  it("lead a signed-out host to their plan through signing in, while the plan isn't for sale", async () => {
    const email = "signed-out@example.com";
    await startStudio(stripe, "signedout", email);
    const { text } = stripe.mailsTo(email)[0]!;
    const link = text.split("\n").find((line) => line.includes("/login?next="))!;
    const path = link.slice(new URL(link).origin.length);
    const signedOut = await visit(path, null, { flag: null });
    expect(signedOut.status).toBe(200);
    expect(await signedOut.text()).toContain('name="next" value="/host/studio"');
    expect((await visit(path, email, { flag: null })).headers.get("location")).toBe("https://example.com/host/studio");
  });

  it.each([["off", false], ["on", true]])("offer the plan again when it ends only while it is for sale: the flag is %s", async (flag, isOffered) => {
    const email = `again-${flag}@example.com`;
    stripe.end(await startStudio(stripe, `again${flag}`, email));
    moveTime(30 * DAY + 5000);
    await plans.everyFiveMinutes!({ ...env, FEATURE_FLAG_STUDIO: flag });
    const mail = stripe.mailsTo(email).at(-1)!;
    expect(mail.subject).toBe("Your Studio plan has ended");
    expect(mail.text.includes("Want it back?")).toBe(isOffered);
  });

  it("are given up on after a day", async () => {
    stripe.mailWorks = false;
    await startStudio(stripe, "stale", "stale@example.com");
    moveTime(DAY + 1000);
    stripe.mailWorks = true;
    await runJob();
    expect(stripe.mails).toEqual([]);
  });

  it("list each event and the day it is deleted when the plan ends", async () => {
    const email = "listed@example.com";
    await addEvent(email, { name: "Ada & Ben", event_date: "2026-06-01" });
    await addEvent("someone-else@example.com", { name: "Private party" });
    const subscription = await startStudio(stripe, "listed", email);
    stripe.end(subscription);
    await sendWebhook(says.deleted(subscription));
    const mail = stripe.mailsTo(email).at(-1)!;
    const expiresAt = await env.DB.prepare("SELECT expires_at FROM events WHERE host_email = ?").bind(email).first<number>("expires_at");
    const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", timeZone: "UTC" }).format(new Date(expiresAt!));
    expect(mail.subject).toBe("Your Studio plan has ended");
    expect(mail.text).toMatch(new RegExp(`Ada & Ben: [A-Z][a-z]+ ${day} `));
    expect(mail.html).toContain("Ada &#38; Ben: ");
    expect(mail.text).not.toContain("Private party");
  });

  it("name every event with its new date when the plan ends, and say its extensions are gone", async () => {
    const email = "lots@example.com";
    for (let made = 0; made < 22; made++) await addEvent(email, { name: `Event ${made}` });
    const subscription = await startStudio(stripe, "lots", email);
    await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
    const mail = stripe.mailsTo(email).at(-1)!;
    expect(mail.subject).toBe("Your Studio payment is refunded, and the plan has ended");
    expect(mail.text.match(/^Event \d+: \w{3} \d+ \w{3}/gm)).toHaveLength(22);
    expect(mail.text).toContain("Any days you added by extending an event ended with the plan.");
  });

  it("don't stop a message from Stripe being taken when they can't be sent", async () => {
    stripe.mailWorks = false;
    const subscription = stripe.subscribe("mailless", "mailless@example.com");
    expect(await sendWebhook(says.checkoutDone(subscription))).toBe(204);
  });
});
