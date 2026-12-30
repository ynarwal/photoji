import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plans } from "../src/features/plans";
import { runExpiry } from "../src/index";
import { signedGuestCookie } from "./guest-cookie";
import { imageOfSize } from "./fake-images";
import { addEvent, addPhotos, eventSession, checkoutDone, photosOf, planOf, quiet, sendWebhook } from "./stripe-events";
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
const eventRow = (id: number) => env.DB.prepare("SELECT plan, studio_id, expires_at, extended FROM events WHERE id = ?").bind(id).first<{ plan: string; studio_id: number | null; expires_at: number; extended: number }>();
const expiryOf = async (id: number) => (await eventRow(id))!.expires_at;

async function create(email: string, fields: Record<string, string> = {}): Promise<number> {
  const response = await visit("/host", email, { method: "POST", form: { name: "Shoot", date: dayFromNow(0), mode: "everyone", ...fields }, flag: null });
  const id = /^\/host\/events\/(\d+)/.exec(response.headers.get("location") ?? "")?.[1];
  if (id === undefined) throw new Error(`Creating the event answered ${response.status}`);
  return Number(id);
}

const hostPage = async (id: number, email: string, page = "") => (await visit(`/host/events/${id}${page}`, email, { flag: null })).text();

const extend = (id: number, email: string) => visit(`/host/events/${id}/extend`, email, { method: "POST", flag: null });

async function addSite(member: string): Promise<number> {
  const id = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Studio Acme', 1) RETURNING id").first<number>("id");
  await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 1)").bind(id, member).run();
  return id!;
}

describe("the free events a new studio already has", () => {
  it("move to the plan and are kept as long as its other events, once, however often Stripe says it started", async () => {
    const email = "moves@example.com";
    const { id } = await addEvent(email, { event_date: dayFromNow(-5) });
    const subscription = await startStudio(stripe, "moves", email);
    const moved = await eventRow(id);
    expect(moved).toMatchObject({ plan: "studio", studio_id: (await studioOf(email))!.id });
    expect(moved!.expires_at).toBeGreaterThanOrEqual(Date.now() + 89 * DAY);
    await env.DB.prepare("UPDATE events SET warned_60_at = 5 WHERE id = ?").bind(id).run();
    for (const body of [says.checkoutDone(subscription), says.changed(subscription), says.invoice("paid", subscription)]) expect(await sendWebhook(body)).toBe(204);
    expect(await eventRow(id)).toEqual(moved);
    expect(await env.DB.prepare("SELECT warned_60_at FROM events WHERE id = ?").bind(id).first("warned_60_at")).toBe(5);
  });

  it("are only that host's own personal ones, by the exact email they signed in with", async () => {
    const email = "exact@example.com";
    const siteId = await addSite(email);
    const own = await addEvent(email);
    const left = await Promise.all([
      addEvent("another@example.com"),
      addEvent("exact@example.co"),
      addEvent("exact+more@example.com"),
      addEvent(email, { site_id: siteId }),
      addEvent("another@example.com", { site_id: siteId }),
    ]);
    await startStudio(stripe, "exact", email);
    expect(await planOf(own.id)).toBe("studio");
    for (const { id } of left) expect(await eventRow(id)).toMatchObject({ plan: "free", studio_id: null });
  });

  it("are found however Stripe spells the email, because both sides hold it trimmed and in lower case", async () => {
    const signedIn = await visit("/host", "spelt@example.com", { method: "POST", form: { name: "Shoot", date: dayFromNow(0) } });
    const id = Number(signedIn.headers.get("location")!.split("/").at(-1));
    const other = await addEvent("Spelt@Example.com");
    expect(await sendWebhook(says.checkoutDone(stripe.subscribe("spelt", " Spelt@Example.COM ")))).toBe(204);
    expect(await planOf(id)).toBe("studio");
    expect(await planOf(other.id)).toBe("free");
  });

  it.each(["unpaid", "over before we heard of it"])("stay free when the studio never started, its subscription being %s", async (state) => {
    const email = `${state.replaceAll(" ", "-")}-moves@example.com`;
    const { id } = await addEvent(email);
    const subscription = stripe.subscribe(`${state.replaceAll(" ", "")}moves`, email);
    if (state === "unpaid") subscription.invoice.status = "open";
    else stripe.end(subscription);
    await sendWebhook(says.checkoutDone(subscription));
    await plans.everyFiveMinutes!(env);
    expect(await studioOf(email)).toMatchObject({ state: "none" });
    expect(await eventRow(id)).toMatchObject({ plan: "free", studio_id: null });
  });

  it.each(["cancelled", "unpaid", "refunded"])("stay free once a studio that ran has ended, %s", async (why) => {
    const email = `ran-${why}@example.com`;
    const subscription = await startStudio(stripe, `ran${why}`, email);
    if (why === "cancelled") {
      stripe.end(subscription);
      await sendWebhook(says.deleted(subscription));
    }
    if (why === "refunded") await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
    if (why === "unpaid") {
      moveTime(subscription.periodEnd + 14 * DAY + 1000 - Date.now());
      stripe.renew(subscription, 2, "open");
      subscription.status = "past_due";
      await sendWebhook(says.invoice("payment_failed", subscription));
    }
    expect(await studioOf(email)).toMatchObject({ state: "ended", why_ended: why });
    const { id } = await addEvent(email);
    const before = await eventRow(id);
    await plans.everyFiveMinutes!(env);
    for (const body of [says.checkoutDone(subscription), says.changed(subscription), says.invoice("paid", subscription)]) expect(await sendWebhook(body)).toBe(204);
    await plans.everyFiveMinutes!(env);
    expect(await studioOf(email)).toMatchObject({ state: "ended", why_ended: why });
    expect(await eventRow(id)).toEqual(before);
    expect(before).toMatchObject({ plan: "free", studio_id: null });
  });

  it("don't include paid events, or ones from before pricing", async () => {
    const email = "bought@example.com";
    const events = await Promise.all(["paid", "guests_100", "before_pricing"].map(async (plan) => ({ plan, ...(await addEvent(email, { plan })) })));
    const before = await Promise.all(events.map(({ id }) => eventRow(id)));
    await startStudio(stripe, "bought", email);
    expect(await Promise.all(events.map(({ id }) => eventRow(id)))).toEqual(before);
  });

  it("include one whose own payment is refunded later", async () => {
    const email = "later@example.com";
    const { id } = await addEvent(email);
    await sendWebhook(checkoutDone(eventSession("later", id)));
    await startStudio(stripe, "later_plan", email);
    expect(await planOf(id)).toBe("paid");
    await sendWebhook(says.refunded("pi_later"));
    expect(await planOf(id)).toBe("free");
    await plans.everyFiveMinutes!(env);
    expect(await planOf(id)).toBe("studio");
  });
});

describe("new events", () => {
  it("are studio events while the plan runs, past the five free ones", async () => {
    const email = "many@example.com";
    await startStudio(stripe, "many", email);
    const ids = [];
    for (let made = 0; made < 7; made++) ids.push(await create(email, { date: dayFromNow(10) }));
    for (const id of ids) expect(await eventRow(id)).toMatchObject({ plan: "studio", studio_id: (await studioOf(email))!.id, expires_at: startOf(dayFromNow(10)) + 90 * DAY });
    expect(await (await visit("/host/new", email, { flag: null })).text()).not.toContain("5 free events");
  });

  it("stay free for everyone else, and for a studio's company events and an ended studio", async () => {
    const email = "newer@example.com";
    const siteId = await addSite(email);
    const subscription = await startStudio(stripe, "newer", email);
    expect(await planOf(await create("stranger-new@example.com"))).toBe("free");
    expect(await eventRow(await create(email, { site: String(siteId) }))).toMatchObject({ plan: "free", studio_id: null });
    stripe.end(subscription);
    await sendWebhook(says.deleted(subscription));
    expect(await eventRow(await create(email))).toMatchObject({ plan: "free", studio_id: null });
  });
});

describe("photos", () => {
  let size = 40;
  const guestCookie = async (token: string) => `guest_name=Zoe; ${await signedGuestCookie(token, crypto.randomUUID())}`;
  const open = async (path: string, token: string) => visit(path, null, { cookie: await guestCookie(token), flag: null });

  async function send(token: string, email: string | null = null): Promise<Response> {
    const form = new FormData();
    form.append("original", new File([imageOfSize("image/jpeg", ++size)], "a.jpg", { type: "image/jpeg" }));
    form.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
    return visit(`/e/${token}/photos`, email, { method: "POST", form, cookie: await guestCookie(token), flag: null });
  }

  it("fit up to 5,000 on a studio event", async () => {
    const email = "room@example.com";
    const { id, token } = await addEvent(email);
    await startStudio(stripe, "room", email);
    await addPhotos(id, 4_999);
    expect((await send(token)).status).toBe(201);
    const refused = await send(token);
    expect([refused.status, await refused.text()]).toEqual([403, expect.stringContaining("This event is full")]);
    expect(await photosOf(id)).toBe(5_000);
  });

  it("are refused from the moment the paid time is over, though Stripe never said anything", async () => {
    const email = "silence@example.com";
    const { id, token } = await addEvent(email);
    const subscription = await startStudio(stripe, "silence", email);
    moveTime(subscription.periodEnd + 14 * DAY - 60_000 - Date.now());
    expect((await send(token)).status).toBe(201);
    moveTime(2 * 60_000);
    const guest = await send(token);
    expect([guest.status, await guest.text()]).toEqual([403, "This event has stopped taking new photos."]);
    const host = await send(token, email);
    expect([host.status, await host.text()]).toEqual([403, expect.stringContaining("Your plan has ended")]);
    expect(await photosOf(id)).toBe(1);
    const page = await (await open(`/e/${token}`, token)).text();
    expect(page).toContain('id="closed"');
    expect(page).toMatch(/<button[^>]*id="add"[^>]*hidden/);
    expect(page).not.toContain("Tap the + button");
    expect(await (await open(`/e/${token}/photos/room`, token)).json()).toEqual({ left: null, upgrade: null });
  });
});

describe("keeping an event longer", () => {
  it("works as often as the host likes while the plan runs, 30 days at a time", async () => {
    const email = "longer@example.com";
    const { id } = await addEvent(email);
    await startStudio(stripe, "longer", email);
    const before = await expiryOf(id);
    for (const times of [1, 2, 3]) {
      expect((await extend(id, email)).status).toBeLessThan(400);
      expect(await eventRow(id)).toMatchObject({ expires_at: before + times * 30 * DAY, extended: times });
    }
  });

  it("stops with the plan, and the extra days go with it", async () => {
    const email = "undone@example.com";
    const { id } = await addEvent(email, { created_at: Date.now() - 60_000 });
    const subscription = await startStudio(stripe, "undone", email);
    const usual = await expiryOf(id);
    for (let times = 0; times < 24; times++) await extend(id, email);
    stripe.end(subscription);
    await sendWebhook(says.deleted(subscription));
    expect(await eventRow(id)).toMatchObject({ expires_at: usual, extended: 0 });
    const refused = await extend(id, email);
    expect([refused.status, await refused.text()]).toEqual([403, expect.stringContaining("Your plan has ended")]);
    expect(await expiryOf(id)).toBe(usual);
  });

  it("is refused to another host", async () => {
    const { id } = await addEvent("keeper@example.com");
    await startStudio(stripe, "keeper", "keeper@example.com");
    const before = await expiryOf(id);
    expect((await extend(id, "taker@example.com")).status).toBeGreaterThanOrEqual(400);
    expect(await expiryOf(id)).toBe(before);
  });

  it("doesn't come from a new date once the event holds more than 10 photos", async () => {
    const email = "dates@example.com";
    await startStudio(stripe, "dates", email);
    const id = await create(email);
    await addPhotos(id, 11);
    const before = await expiryOf(id);
    const response = await visit(`/host/events/${id}/details`, email, { method: "POST", form: { name: "Shoot", date: dayFromNow(300) }, flag: null });
    expect(response.status).toBeLessThan(400);
    expect(await env.DB.prepare("SELECT event_date FROM events WHERE id = ?").bind(id).first("event_date")).toBe(dayFromNow(300));
    expect(await expiryOf(id)).toBe(before);
  });
});

describe("the host's own page for a studio event", () => {
  it("names the plan while it runs, and offers no upgrade, single refund or lost payment", async () => {
    const email = "words@example.com";
    const { id } = await addEvent(email);
    await startStudio(stripe, "words", email);
    const page = await hostPage(id, email);
    expect(page).toContain("Monthly plan</h2>");
    expect(page).toContain("Your monthly plan covers this event, with every feature.");
    expect(page).not.toContain('data-sheet="upgrade-sheet"');
    expect(page).not.toContain('data-sheet="refund-sheet"');
    const settings = await hostPage(id, email, "/settings");
    expect(settings).toContain('data-sheet="extend-sheet"');
    expect(settings).toContain("as often as you like while you have the monthly plan");
    expect(settings).not.toContain("What you paid for this event");
    await extend(id, email);
    const extended = await hostPage(id, email, "/settings");
    expect(extended).toContain('data-sheet="extend-sheet"');
    expect(extended).not.toContain("Keep photos longer");
    expect(await (await visit("/host", email, { flag: null })).text()).toContain('<small class="plan">Monthly</small>');
  });

  it("says it takes no more photos once the plan is over, and stops offering to keep it", async () => {
    const email = "words-over@example.com";
    const { id } = await addEvent(email, { event_date: dayFromNow(20) });
    const subscription = await startStudio(stripe, "wordsover", email);
    expect(await hostPage(id, email)).toContain('id="not-started"');
    await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() + 3 * DAY, id).run();
    const page = await hostPage(id, email);
    expect(page).toContain("Your plan has ended, so this event takes no new photos.");
    expect(page).not.toContain('id="not-started"');
    expect(page).not.toContain('<button type="button" class="extend-soon"');
    const settings = await hostPage(id, email, "/settings");
    expect(settings).not.toContain('data-sheet="extend-sheet"');
    expect(settings).not.toContain("Keep photos longer");
  });

  it("warns the host before it is deleted, with what they can still do", async () => {
    const [running, ended] = ["warn-on@example.com", "warn-off@example.com"];
    const events = [await addEvent(running, { name: "Still on" }), await addEvent(ended, { name: "Now over" })];
    await startStudio(stripe, "warnon", running);
    const subscription = await startStudio(stripe, "warnoff", ended);
    await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
    for (const { id } of events) await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() + 5 * DAY, id).run();
    await runExpiry(env);
    const warning = (email: string) => stripe.mailsTo(email).at(-1)!.text;
    expect(warning(running)).toContain("another 30 days, as often as you like while you have the monthly plan");
    expect(warning(ended)).toContain("Your plan has ended, so download every photo you want to keep before then.");
  });
});

describe("when the plan ends", () => {
  it("keeps each event until its usual date, or 30 days if that is later, and 90 days at the most", async () => {
    const email = "ends@example.com";
    const ahead = await addEvent(email, { event_date: dayFromNow(60) });
    const recent = await addEvent(email, { event_date: dayFromNow(-10), created_at: Date.now() - 85 * DAY });
    const old = await addEvent(email, { event_date: dayFromNow(-80), created_at: Date.now() - 85 * DAY, expires_at: Date.now() + DAY });
    const subscription = await startStudio(stripe, "ends", email);
    stripe.end(subscription);
    await sendWebhook(says.deleted(subscription));
    const endedAt = (await studioOf(email))!.works_until;
    expect(await expiryOf(ahead.id)).toBe(endedAt + 90 * DAY);
    expect(await expiryOf(recent.id)).toBe(startOf(dayFromNow(-10)) + 90 * DAY);
    expect(await expiryOf(old.id)).toBe(endedAt + 30 * DAY);
  });

  it("is applied by the nightly job before anything is deleted, though no message ever came", async () => {
    const email = "nightly@example.com";
    const { id } = await addEvent(email, { event_date: dayFromNow(-60), created_at: Date.now() - 60 * DAY });
    const subscription = await startStudio(stripe, "nightly", email);
    const worksUntil = subscription.periodEnd + 14 * DAY;
    await env.DB.prepare("UPDATE events SET expires_at = ?, extended = 9 WHERE id = ?").bind(worksUntil + DAY, id).run();
    moveTime(worksUntil + 60_000 - Date.now());
    await runExpiry(env);
    expect(await eventRow(id)).toMatchObject({ expires_at: worksUntil + 30 * DAY, extended: 0 });
  });

  it("leaves the free 30 days after a refund, and never longer than the event already had", async () => {
    const email = "refunds@example.com";
    const { id } = await addEvent(email);
    const soon = await addEvent(email);
    const subscription = await startStudio(stripe, "refunds", email);
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() + 5 * DAY, soon.id).run();
    await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
    expect(Math.abs((await expiryOf(id)) - (Date.now() + 30 * DAY))).toBeLessThan(60_000);
    expect(await expiryOf(soon.id)).toBeLessThanOrEqual(Date.now() + 5 * DAY);
  });

  it("is undone when the host starts the plan again", async () => {
    const email = "returns@example.com";
    const { id } = await addEvent(email);
    const first = await startStudio(stripe, "returns1", email);
    await sendWebhook(says.refunded(first.invoice.paymentIntent));
    await startStudio(stripe, "returns2", email);
    expect(await expiryOf(id)).toBeGreaterThan(Date.now() + 88 * DAY);
    expect((await extend(id, email)).status).toBeLessThan(400);
  });

  it("doesn't touch another studio's events", async () => {
    const other = await addEvent("running@example.com");
    await startStudio(stripe, "running", "running@example.com");
    const before = await eventRow(other.id);
    const subscription = await startStudio(stripe, "stops", "stops@example.com");
    await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
    expect(await eventRow(other.id)).toEqual(before);
  });
});
