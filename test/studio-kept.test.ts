import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runExpiry } from "../src/index";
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

const dayFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const startOf = (date: string) => Date.parse(`${date}T00:00:00Z`);
const expiryOf = async (id: number) => (await env.DB.prepare("SELECT expires_at FROM events WHERE id = ?").bind(id).first<number>("expires_at"))!;
const endOf = async (email: string) => (await studioOf(email))!.works_until;

type Ending = "cancelled" | "unpaid" | "refunded";

async function planThatEnded(name: string, ending: Ending, dates: string[]): Promise<{ email: string; ids: number[]; endedAt: number }> {
  const email = `${name}@example.com`;
  const events = [];
  for (const event_date of dates) events.push(await addEvent(email, { event_date, created_at: Date.now() - 100 * DAY }));
  const subscription = await startStudio(stripe, name, email);
  if (ending === "refunded") await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
  if (ending !== "refunded") {
    stripe.end(subscription, ending === "unpaid" ? "payment_failed" : "cancellation_requested");
    if (ending === "unpaid") moveTime(subscription.periodEnd + 15 * DAY - Date.now());
    await sendWebhook(says.deleted(subscription));
  }
  return { email, ids: events.map(({ id }) => id), endedAt: await endOf(email) };
}

const changeDate = (id: number, email: string, date: string) => visit(`/host/events/${id}/details`, email, { method: "POST", form: { name: "Shoot", date }, flag: null });

describe("once a plan is cancelled", () => {
  it("deletes each event 90 days after its last day, but 30 days after the plan at the soonest and 90 at the latest", async () => {
    const [longAgo, lastMonth, soon, farAhead] = [dayFromNow(-80), dayFromNow(-20), dayFromNow(60), dayFromNow(600)];
    const { ids, endedAt } = await planThatEnded("kept-cancelled", "cancelled", [longAgo, lastMonth, soon, farAhead]);
    expect(await Promise.all(ids.map(expiryOf))).toEqual([endedAt + 30 * DAY, startOf(lastMonth) + 90 * DAY, endedAt + 90 * DAY, endedAt + 90 * DAY]);
  });

  it("holds to the same 90 days when the payment failed instead", async () => {
    const { ids, endedAt } = await planThatEnded("kept-unpaid", "unpaid", [dayFromNow(600)]);
    expect(await expiryOf(ids[0]!)).toBe(endedAt + 90 * DAY);
  });

  it("isn't put off by the nightly job, which keeps older events for their date", async () => {
    const { ids, endedAt } = await planThatEnded("kept-nightly", "cancelled", [dayFromNow(600)]);
    await runExpiry(env);
    expect(await expiryOf(ids[0]!)).toBe(endedAt + 90 * DAY);
  });

  it("follows a new date only as far as those 90 days", async () => {
    const { email, ids, endedAt } = await planThatEnded("kept-moved", "cancelled", [dayFromNow(-50)]);
    const [id] = ids as [number];
    const nextWeek = dayFromNow(-30);
    expect((await changeDate(id, email, nextWeek)).status).toBeLessThan(400);
    expect(await expiryOf(id)).toBe(startOf(nextWeek) + 90 * DAY);
    expect((await changeDate(id, email, dayFromNow(500))).status).toBeLessThan(400);
    expect(await expiryOf(id)).toBe(endedAt + 90 * DAY);
    expect((await changeDate(id, email, dayFromNow(-300))).status).toBeLessThan(400);
    expect(await expiryOf(id)).toBe(endedAt + 90 * DAY);
  });

  it("gives an event its full 90 days back when the plan is started again", async () => {
    const farAhead = dayFromNow(600);
    const { email, ids } = await planThatEnded("kept-again", "cancelled", [farAhead]);
    await startStudio(stripe, "kept-again-2", email);
    expect(await expiryOf(ids[0]!)).toBe(startOf(farAhead) + 90 * DAY);
  });
});

describe("once the first month is refunded", () => {
  it("deletes each event 30 days after its last day or the refund, and never over 90 days after the plan ended", async () => {
    const soon = dayFromNow(20);
    const { ids, endedAt } = await planThatEnded("kept-refund", "refunded", [dayFromNow(-5), soon, dayFromNow(600)]);
    const [now, later, latest] = await Promise.all(ids.map(expiryOf));
    expect(Math.abs(now! - (endedAt + 30 * DAY))).toBeLessThan(60_000);
    expect(later).toBe(startOf(soon) + 30 * DAY);
    expect(latest).toBe(endedAt + 90 * DAY);
  });

  it("isn't put off by the nightly job or a new date", async () => {
    const { email, ids, endedAt } = await planThatEnded("kept-refund-moved", "refunded", [dayFromNow(-5), dayFromNow(600)]);
    const before = await Promise.all(ids.map(expiryOf));
    await runExpiry(env);
    expect(await Promise.all(ids.map(expiryOf))).toEqual(before);
    for (const id of ids) expect((await changeDate(id, email, dayFromNow(400))).status).toBeLessThan(400);
    expect(await Promise.all(ids.map(expiryOf))).toEqual(before);
    expect(before[1]).toBe(endedAt + 90 * DAY);
  });
});

describe("an event whose plan is running", () => {
  it("still moves its expiry with its date, however far", async () => {
    const email = "kept-running@example.com";
    const { id } = await addEvent(email, { event_date: dayFromNow(5) });
    await startStudio(stripe, "kept-running", email);
    const farAhead = dayFromNow(500);
    expect((await changeDate(id, email, farAhead)).status).toBeLessThan(400);
    expect(await expiryOf(id)).toBe(startOf(farAhead) + 90 * DAY);
  });
});
