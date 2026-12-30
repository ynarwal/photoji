import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatEventDate } from "../src/core/html";
import { STUDIO_BYTES } from "../src/core/studio-room";
import { runExpiry } from "../src/features/expiry";
import { plans } from "../src/features/plans";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";
import { addEvent, chargeRefunded, checkoutDone, creditsOf, eventSession, packSession, quiet, sendWebhook } from "./stripe-events";
import { clearStudios, DAY, FakeStripe, moveTime, says, startStudio, visit, type FakeSubscription } from "./studio-stripe";

let stripe: FakeStripe;
let size = 5_000;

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

type Row = { plan: string; studio_id: number | null; expires_at: number; extended: number; warned_60_at: number | null; photo_bytes: number | null };
const eventRow = async (id: number) => (await env.DB.prepare("SELECT plan, studio_id, expires_at, extended, warned_60_at, photo_bytes FROM events WHERE id = ?").bind(id).first<Row>())!;
const dayFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const startOf = (date: string) => Date.parse(`${date}T00:00:00Z`);

type Event = { id: number; token: string; email: string; subscription: FakeSubscription };

async function eventOnPlan(name: string, days = 0): Promise<Event> {
  const email = `${name}@example.com`;
  const { id, token } = await addEvent(email, { event_date: dayFromNow(days), created_at: Date.now() - 60_000 });
  return { id, token, email, subscription: await startStudio(stripe, name, email) };
}

async function endPlan({ subscription }: Event): Promise<void> {
  stripe.end(subscription);
  moveTime(subscription.periodEnd - Date.now() + 1000);
  await sendWebhook(says.deleted(subscription));
}

async function endedEvent(name: string, days = 0): Promise<Event> {
  const event = await eventOnPlan(name, days);
  await endPlan(event);
  return event;
}

const pay = (name: string, { id }: Event) => sendWebhook(checkoutDone(eventSession(name, id)));
const refund = (name: string) => sendWebhook(chargeRefunded(name));
const extend = ({ id, email }: Event) => visit(`/host/events/${id}/extend`, email, { method: "POST", flag: null });
const hostPage = async ({ id, email }: Event, page = "") => (await visit(`/host/events/${id}${page}`, email, { flag: null })).text();

async function sendPhoto({ token }: Event): Promise<Response> {
  const form = new FormData();
  form.append("original", new File([imageOfSize("image/jpeg", ++size)], "a.jpg", { type: "image/jpeg" }));
  form.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  const cookie = `guest_name=Zoe; ${await signedGuestCookie(token, crypto.randomUUID())}`;
  return visit(`/e/${token}/photos`, null, { method: "POST", form, cookie, flag: null });
}

const addPhoto = async (event: Event) => (await sendPhoto(event)).status;

async function restart(name: string, { email }: Event): Promise<FakeSubscription> {
  return startStudio(stripe, name, email);
}

describe("buying one event after the Studio plan ended", () => {
  it("makes it a normal paid event that takes photos again and can be extended once", async () => {
    const event = await endedEvent("buys");
    const before = await eventRow(event.id);
    expect(await addPhoto(event)).toBe(403);
    expect(await pay("buys", event)).toBe(204);
    const bought = await eventRow(event.id);
    expect(bought).toMatchObject({ plan: "paid", expires_at: before.expires_at, extended: 0 });
    expect(await addPhoto(event)).toBe(201);
    await extend(event);
    expect((await eventRow(event.id)).expires_at).toBe(before.expires_at + 30 * DAY);
    expect((await extend(event)).status).toBe(409);
  });

  it("keeps the later of its date and a paid event's date", async () => {
    const event = await eventOnPlan("later", 10);
    await sendWebhook(says.refunded(event.subscription.invoice.paymentIntent));
    const before = await eventRow(event.id);
    const paidDate = startOf(dayFromNow(10)) + 90 * DAY;
    expect(before.expires_at).toBeLessThan(paidDate);
    await pay("later", event);
    expect((await eventRow(event.id)).expires_at).toBe(paidDate);
  });

  it("opens Stripe's page for one event, and is offered with its price on the event and in the list", async () => {
    const event = await endedEvent("offer");
    const page = await hostPage(event);
    expect(page).toContain("Your Studio plan has ended, so this event takes no new photos.");
    expect(page).toContain("Buy this event");
    expect(page).toContain("$19");
    expect(page).not.toContain("free event");
    expect(await (await visit("/host", event.email, { flag: null })).text()).toContain(`href="/host/events/${event.id}/upgrade"`);
    stripe.calls.length = 0;
    const answer = await visit(`/host/events/${event.id}/upgrade`, event.email, { method: "POST", form: { currency: "usd" }, flag: null });
    expect(answer.status).toBe(303);
    expect(stripe.calls.at(-1)!.sent).toMatchObject({ mode: "payment", "metadata[event_id]": String(event.id) });
  });

  it("says Stripe is confirming until the payment arrives, then thanks them", async () => {
    const event = await endedEvent("confirming");
    expect(await hostPage(event, "?checkout=done")).toContain('id="payment-confirming"');
    await pay("confirming", event);
    expect(await hostPage(event, "?checkout=done")).toContain("Thanks, your payment went through.");
  });

  it("isn't sold while the plan runs, however the request is made", async () => {
    const event = await eventOnPlan("covered");
    expect(await hostPage(event)).not.toContain("Buy this event");
    for (const path of ["upgrade", "use-prepaid"]) {
      expect((await visit(`/host/events/${event.id}/${path}`, event.email, { method: "POST", form: { currency: "usd" }, flag: null })).status).toBe(400);
    }
  });

  it("gives the money back when the plan was started again before the payment arrived", async () => {
    const event = await endedEvent("crossed");
    await restart("crossed2", event);
    const before = await eventRow(event.id);
    expect(await pay("crossed", event)).toBe(204);
    expect(await eventRow(event.id)).toEqual(before);
    expect(stripe.refunded).toContain("pi_crossed");
  });

  it("can be done with a prepaid event, once", async () => {
    const event = await endedEvent("prepaid");
    await sendWebhook(checkoutDone(packSession("prepaid", event.email)));
    const use = () => visit(`/host/events/${event.id}/use-prepaid`, event.email, { method: "POST", flag: null });
    expect((await use()).status).toBe(303);
    expect((await use()).status).toBe(400);
    expect((await eventRow(event.id)).plan).toBe("paid");
    expect((await creditsOf(event.email)).filter(({ event_id }) => event_id !== null)).toHaveLength(1);
  });
});

describe("refunding that payment", () => {
  it("puts the event back exactly where it was, extension included", async () => {
    const event = await endedEvent("back");
    const before = await eventRow(event.id);
    await pay("back", event);
    await extend(event);
    expect(await refund("back")).toBe(204);
    expect(await eventRow(event.id)).toMatchObject({ plan: "studio", studio_id: before.studio_id, expires_at: before.expires_at });
    expect(await addPhoto(event)).toBe(403);
  });

  it("puts back the earlier date it had when paying had moved it out", async () => {
    const event = await eventOnPlan("moved", 10);
    await sendWebhook(says.refunded(event.subscription.invoice.paymentIntent));
    const before = await eventRow(event.id);
    await pay("moved", event);
    moveTime(5 * DAY);
    await refund("moved");
    expect((await eventRow(event.id)).expires_at).toBe(before.expires_at);
  });

  it("keeps it 30 days at most once photos were added after paying", async () => {
    const event = await endedEvent("filled", 60);
    await pay("filled", event);
    expect(await addPhoto(event)).toBe(201);
    moveTime(DAY);
    const latest = Math.max(Date.now(), startOf(dayFromNow(29))) + 30 * DAY;
    await refund("filled");
    const { expires_at } = await eventRow(event.id);
    expect(expires_at).toBeLessThanOrEqual(latest);
    expect(expires_at).toBeGreaterThan(Date.now() + 29 * DAY);
  });

  it("leaves a week to download the photos when its earlier date has passed or is close", async () => {
    const event = await endedEvent("notice");
    const soon = Date.now() + 2 * DAY;
    await env.DB.prepare("UPDATE events SET expires_at = ?, event_date = ? WHERE id = ?").bind(soon, dayFromNow(-85), event.id).run();
    await pay("notice", event);
    await extend(event);
    moveTime(10 * DAY);
    await refund("notice");
    const { expires_at } = await eventRow(event.id);
    expect(Math.abs(expires_at - (Date.now() + 7 * DAY))).toBeLessThan(5_000);
  });

  it("never gives another extension by paying again", async () => {
    const event = await endedEvent("again");
    const before = await eventRow(event.id);
    for (const time of [1, 2, 3]) {
      await pay(`again${time}`, event);
      await extend(event);
      await refund(`again${time}`);
    }
    await pay("again4", event);
    expect((await extend(event)).status).toBe(409);
    expect((await eventRow(event.id)).expires_at).toBe(before.expires_at);
  });

  it("names the same date before the host confirms as the one it gets, and says what happens", async () => {
    const event = await endedEvent("sheet");
    const before = await eventRow(event.id);
    await pay("sheet", event);
    await extend(event);
    const page = await hostPage(event);
    const sheet = page.slice(page.indexOf('id="refund-sheet"'));
    expect(sheet).toContain("it goes back to how it was when your Studio plan ended");
    expect(sheet).not.toContain("free");
    await visit(`/host/events/${event.id}/refund`, event.email, { method: "POST", flag: null });
    const { expires_at, plan } = await eventRow(event.id);
    expect([plan, expires_at]).toEqual(["studio", before.expires_at]);
    expect(sheet).toContain(`deleted on ${formatEventDate(new Date(expires_at).toISOString().slice(0, 10))}, not`);
    const mail = stripe.mailsTo(event.email).at(-1)!;
    expect(mail.subject).toContain("Refunded");
    expect(mail.text).toContain(`deleted for good on ${formatEventDate(new Date(expires_at).toISOString().slice(0, 10))}. Download them before then.`);
    expect(mail.text).toMatch(/Download every photo:\nhttp\S+\/download\//);
    expect(mail.text).not.toContain("free event");
    expect(await hostPage(event, "?refunded")).toContain("Your refund is on its way");
  });

  it("hands the event to the plan when it was started again meanwhile", async () => {
    const event = await endedEvent("resumed");
    await pay("resumed", event);
    await addPhoto(event);
    await restart("resumed2", event);
    const before = await eventRow(event.id);
    expect(before.plan).toBe("paid");
    expect(await hostPage(event)).toContain("your Studio plan covers it from then on");
    await refund("resumed");
    expect(await eventRow(event.id)).toMatchObject({ plan: "studio", expires_at: before.expires_at, photo_bytes: before.photo_bytes });
    expect(before.photo_bytes).toBeGreaterThan(0);
    expect(await addPhoto(event)).toBe(201);
    expect(stripe.mailsTo(event.email).at(-1)!.text).toContain("your Studio plan covers it now");
  });
});

describe("paying, refunding and starting again can't buy cheap hosting", () => {
  const JUST_BEFORE = 60_000;
  const waitUntilNearly = async ({ id }: Event) => moveTime((await eventRow(id)).expires_at - JUST_BEFORE - Date.now());

  it.each([
    ["at once", 0, false],
    ["on the last day of the 14", 13, false],
    ["on the last day of the 14, with new photos each time", 13, true],
    ["just before it expires", null, false],
  ])("never outlives the first purchase, bought and refunded ten times: refunded %s", async (_, daysKept, addsPhotos) => {
    const name = `ten${daysKept}${addsPhotos}`;
    const event = await endedEvent(name);
    await waitUntilNearly(event);
    await pay(`${name}0`, event);
    const latest = (await eventRow(event.id)).expires_at + 30 * DAY;
    for (let time = 0; time < 10; time++) {
      if (time > 0) await pay(`${name}${time}`, event);
      expect((await extend(event)).status).toBe(time === 0 ? 303 : 409);
      if (addsPhotos) expect(await addPhoto(event)).toBe(201);
      const whilePaid = (await eventRow(event.id)).expires_at;
      const left = whilePaid - JUST_BEFORE - Date.now();
      moveTime(daysKept === null ? left : Math.min(daysKept * DAY, left));
      await refund(`${name}${time}`);
      const { plan, expires_at } = await eventRow(event.id);
      expect(plan).toBe("studio");
      expect(expires_at).toBeLessThanOrEqual(whilePaid);
      expect(expires_at).toBeLessThanOrEqual(latest);
      await waitUntilNearly(event);
      await runExpiry(env);
      expect(await eventRow(event.id)).toMatchObject({ plan: "studio", expires_at });
    }
    moveTime(latest - Date.now());
    await runExpiry(env);
    expect(await eventRow(event.id)).toBeNull();
  });

  it("takes no photos during the week left to download them, and says the plan has ended", async () => {
    const event = await endedEvent("weekleft");
    await waitUntilNearly(event);
    await pay("weekleft", event);
    await extend(event);
    await refund("weekleft");
    expect((await eventRow(event.id)).expires_at).toBeGreaterThan(Date.now() + 6 * DAY);
    const refused = await sendPhoto(event);
    expect(refused.status).toBe(403);
    expect(await hostPage(event)).toContain("Your Studio plan has ended");
  });

  it("offers to sell an event about to expire only while buying it can still keep it longer", async () => {
    const event = await endedEvent("offered");
    await waitUntilNearly(event);
    await runExpiry(env);
    const offer = stripe.mailsTo(event.email).at(-1)!;
    expect(offer.text).toContain("Or buy this event on its own, then extend it once by another 30 days:");
    await pay("offered", event);
    await extend(event);
    await refund("offered");
    await waitUntilNearly(event);
    await runExpiry(env);
    const last = stripe.mailsTo(event.email).at(-1)!;
    expect(last.text).toContain("Your Studio plan has ended, so download every photo you want to keep before then.");
    expect(last.text).not.toContain("buy this event");
  });

  it("drops the plan's extensions before a payment that lands just after the plan ends", async () => {
    const event = await eventOnPlan("window");
    for (let times = 0; times < 5; times++) await extend(event);
    const far = await eventRow(event.id);
    moveTime(event.subscription.periodEnd + 15 * DAY - Date.now());
    await pay("window", event);
    const bought = await eventRow(event.id);
    expect(bought).toMatchObject({ plan: "paid", extended: 0 });
    expect(bought.expires_at).toBeLessThan(far.expires_at - 60 * DAY);
  });

  it("refuses to extend while the plan holds more than its 200 GB, and allows it again after", async () => {
    const event = await eventOnPlan("overfull");
    const over = STUDIO_BYTES + 26 * 1024 * 1024;
    const setBytes = (bytes: number) => env.DB.prepare("UPDATE events SET photo_bytes = ? WHERE id = ?").bind(bytes, event.id).run();
    await setBytes(over);
    const before = await eventRow(event.id);
    const refused = await extend(event);
    expect([refused.status, await refused.text()]).toEqual([403, "Your Studio plan holds more than its 200 GB, so events can’t be extended. Delete an event or photos you don’t need first."]);
    expect(await eventRow(event.id)).toEqual(before);
    await setBytes(STUDIO_BYTES + 25 * 1024 * 1024);
    expect((await extend(event)).status).toBeLessThan(400);
    expect((await eventRow(event.id)).expires_at).toBe(before.expires_at + 30 * DAY);
  });

  it("counts an event refunded into a running plan towards its 200 GB", async () => {
    const event = await endedEvent("refill");
    await pay("refill", event);
    await restart("refill2", event);
    await env.DB.prepare("UPDATE events SET photo_bytes = ? WHERE id = ?").bind(STUDIO_BYTES, event.id).run();
    const other = await addEvent(event.email, { plan: "studio", studio_id: (await eventRow(event.id)).studio_id!, photo_bytes: 0, copy_bytes: 0 });
    expect(await addPhoto({ ...event, ...other })).toBe(201);
    await refund("refill");
    expect(await addPhoto({ ...event, ...other })).toBe(403);
  });

  it("ends a refunded month and a refunded event no later than the refund alone would", async () => {
    const event = await eventOnPlan("both", -5);
    await sendWebhook(says.refunded(event.subscription.invoice.paymentIntent));
    const before = await eventRow(event.id);
    await pay("both", event);
    await extend(event);
    await refund("both");
    await plans.everyFiveMinutes!(env);
    expect((await eventRow(event.id)).expires_at).toBe(before.expires_at);
  });
});
