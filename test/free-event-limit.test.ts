import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activeFreeEvents } from "../src/features/host-home/free-limit";
import { addEvent, chargeRefunded, checkoutDone, creditsOf, eventSession, pageText, planOf, post, quiet, sendWebhook, signIn } from "./stripe-events";
import { TODAY } from "./today";

const DAY_MS = 86_400_000;
const AT_THE_LIMIT = "All 5 of your free events are in use";

beforeEach(() => void quiet());
afterEach(() => vi.restoreAllMocks());

let hosts = 0;

async function hostWith(freeEvents: number) {
  const email = `free-limit-${++hosts}@example.com`;
  const cookie = await signIn(email);
  const ids: number[] = [];
  for (let n = 1; n <= freeEvents; n++) ids.push((await addEvent(email, { name: `Party ${n}` })).id);
  return { email, cookie, ids };
}

const create = (cookie: string, fields: Record<string, string> = {}) => post("/host", cookie, { name: "One more", date: TODAY, ...fields });
const eventsOf = (email: string) => env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE host_email = ?").bind(email).first<number>("n");
const createdId = (response: Response) => Number(response.headers.get("location")?.match(/^\/host\/events\/(\d+)/)?.[1]);

async function giveCredits(email: string, credits: number) {
  const add = env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES (?, ?, ?, 'paid', ?)");
  await env.DB.batch(Array.from({ length: credits }, (_, i) => add.bind(`cs_${email}`, i + 1, email, Date.now())));
}

async function addSite(member: string): Promise<number> {
  const id = (await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', 1) RETURNING id").first<number>("id"))!;
  await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 1)").bind(id, member).run();
  return id;
}

describe("at most 5 active free events for each account", () => {
  it("creates the 5th and refuses the 6th", async () => {
    const { email, cookie } = await hostWith(4);
    expect((await create(cookie)).status).toBe(303);
    expect(await eventsOf(email)).toBe(5);

    const refused = await create(cookie);
    expect(refused.status).toBe(409);
    expect(await refused.text()).toContain(AT_THE_LIMIT);
    expect(await eventsOf(email)).toBe(5);
  });

  it("lets one of two through when both are created at once with room for one", async () => {
    const { email, cookie } = await hostWith(4);
    const answers = await Promise.all([create(cookie), create(cookie), create(cookie)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([303, 409, 409]);
    expect(await eventsOf(email)).toBe(5);
  });

  it("counts only this account's events", async () => {
    const full = await hostWith(5);
    const other = await hostWith(0);
    expect((await create(full.cookie)).status).toBe(409);
    expect((await create(other.cookie)).status).toBe(303);
    const page = await (await create(full.cookie)).text();
    expect(page).not.toContain("One more</a>");
  });

  it("doesn't count expired, paid, pre-pricing or company events", async () => {
    const { email, cookie } = await hostWith(4);
    const siteId = await addSite(email);
    await addEvent(email, { expires_at: Date.now() - 1 });
    await addEvent(email, { expires_at: null, created_at: Date.now() - 91 * DAY_MS });
    for (const plan of ["paid", "guests_25", "before_pricing"]) await addEvent(email, { plan });
    await addEvent(email, { site_id: siteId });
    expect((await create(cookie)).status).toBe(303);
    expect((await create(cookie)).status).toBe(409);
  });

  it("counts an old event with no stored expiry until its 90 days are over", async () => {
    const { email, cookie } = await hostWith(4);
    await addEvent(email, { expires_at: null, created_at: Date.now() - 89 * DAY_MS });
    expect((await create(cookie)).status).toBe(409);
  });

  it("never limits a company's events", async () => {
    const { email, cookie } = await hostWith(5);
    const siteId = String(await addSite(email));
    for (let n = 0; n < 6; n++) expect((await create(cookie, { site: siteId })).status).toBe(303);
    const personal = await create(cookie, { site: "personal" });
    expect(personal.status).toBe(409);
    expect(await personal.text()).toContain("Your company’s events don’t count, and you can create as many as you need.");
  });

  it("has room again once an event is deleted, upgraded or expired", async () => {
    const { cookie, ids } = await hostWith(5);
    const [deleted, upgraded, expired] = ids;
    expect((await create(cookie)).status).toBe(409);

    expect((await post(`/host/events/${deleted}/delete`, cookie, { confirm_name: "Party 1" })).status).toBe(303);
    expect((await create(cookie)).status).toBe(303);
    expect((await create(cookie)).status).toBe(409);

    await sendWebhook(checkoutDone(eventSession(`room_${upgraded}`, upgraded!)));
    expect((await create(cookie)).status).toBe(303);
    expect((await create(cookie)).status).toBe(409);

    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1, expired).run();
    expect((await create(cookie)).status).toBe(303);
  });

  it("keeps every event of an account that a refund takes over the limit, and only refuses another", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ id: "email" }));
    const { email, cookie, ids } = await hostWith(5);
    await sendWebhook(checkoutDone(eventSession("over_limit", ids[0]!)));
    expect((await create(cookie)).status).toBe(303);
    expect(await sendWebhook(chargeRefunded("over_limit"))).toBe(204);

    expect(await planOf(ids[0]!)).toBe("free");
    expect(await eventsOf(email)).toBe(6);
    const refused = await create(cookie);
    expect(refused.status).toBe(409);
    expect((await refused.text()).match(/aria-label="Upgrade /g)).toHaveLength(6);
    expect((await pageText(`/host/events/${ids[0]}`, cookie))).toContain("Free plan");
  });
});

describe("what a host at the limit sees", () => {
  it("is told the limit and the ways on, with a way to each event, in new tabs that leave the form alone", async () => {
    const { cookie, ids } = await hostWith(5);
    const page = await (await create(cookie)).text();
    expect(page).toContain("You can have 5 free events at a time. To make another, upgrade one, delete one, or wait for one to expire.");
    expect(page).toContain("Each link opens in a new tab, so what you typed stays here.");
    expect(page).toMatch(/<div class="card free-limit" role="alert"/);
    for (const [index, id] of ids.entries()) {
      expect(page).toContain(`<a href="/host/events/${id}/upgrade" target="_blank" rel="noopener" aria-label="Upgrade Party ${index + 1}">Upgrade</a>`);
      expect(page).toContain(`<a href="/host/events/${id}/settings" target="_blank" rel="noopener" aria-label="Delete Party ${index + 1}, in its settings">Delete</a>`);
    }
  });

  it("keeps everything that was typed", async () => {
    const { email, cookie } = await hostWith(5);
    const siteId = await addSite(email);
    const page = await (await create(cookie, { name: 'Ann & Bo "25"', date: "2026-06-01", end_date: "2026-06-03", mode: "everyone", site: "personal" })).text();
    expect(page).toContain('value="Ann &#38; Bo &#34;25&#34;"');
    expect(page).toMatch(/name="date" value="2026-06-01"/);
    expect(page).toMatch(/name="end_date" value="2026-06-03"/);
    expect(page).toMatch(/<input[^>]*name="mode"[^>]*checked/);
    expect(page).toMatch(/name="site" value="personal" checked/);
    expect(page).not.toMatch(new RegExp(`name="site" value="${siteId}" checked`));

    const guestsOff = await (await create(cookie)).text();
    expect(guestsOff).not.toMatch(/<input[^>]*name="mode"[^>]*checked/);
  });

  it("keeps the switch for guests' photos when the form is sent back for another reason too", async () => {
    const { cookie } = await hostWith(0);
    const page = await (await create(cookie, { date: "", mode: "everyone" })).text();
    expect(page).toContain("Please choose the event date.");
    expect(page).toMatch(/<input[^>]*name="mode"[^>]*checked/);
  });

  it("is told before typing anything, on the new event page a visitor lands on after signing in", async () => {
    const { cookie } = await hostWith(5);
    const page = await pageText("/host/new", cookie);
    expect(page).toContain(AT_THE_LIMIT);
    expect(page).not.toMatch(/<div class="card free-limit" role="alert"/);
    expect(page).toContain('name="name"');
    expect(await pageText("/host/new", (await hostWith(4)).cookie)).not.toContain(AT_THE_LIMIT);
  });

  it("gets that page from the host home, instead of a sheet that can't create anything", async () => {
    expect(await pageText("/host", (await hostWith(5)).cookie)).not.toContain('id="new-sheet"');
    expect(await pageText("/host", (await hostWith(4)).cookie)).toContain('id="new-sheet"');
  });

  it("lists the soonest to expire first, and leaves out what doesn't count", () => {
    const now = Date.now();
    const event = (id: number, columns = {}) => ({ id, name: `E${id}`, plan: "free", site_id: null, expires_at: now + id * DAY_MS, ...columns }) as Parameters<typeof activeFreeEvents>[0][number];
    const events = [event(3), event(1), event(2), event(4, { plan: "paid" }), event(5, { site_id: 7 }), event(6, { expires_at: now }), event(7, { plan: "before_pricing" })];
    expect(activeFreeEvents(events, now).map(({ id }) => id)).toEqual([1, 2, 3]);
  });

  it.each([[6, 2], [8, 4]])("is told with %i events, more than the limit, that %i have to go before another", async (held, toFree) => {
    const { cookie, ids } = await hostWith(held);
    const refused = await create(cookie);
    expect(refused.status).toBe(409);
    const page = await refused.text();
    expect(page).toContain(`You have ${held} free events`);
    expect(page).toContain(`You can have 5 free events at a time. You keep the ones you have. To make another, upgrade or delete ${toFree} of them, or wait for ${toFree} to expire.`);
    expect(page).not.toContain("All 5 of your free events are in use");

    const remove = (count: number) => env.DB.batch(ids.slice(0, count).map((id) => env.DB.prepare("UPDATE events SET expires_at = 1 WHERE id = ?").bind(id)));
    await remove(toFree - 1);
    const stillRefused = await create(cookie);
    expect(stillRefused.status).toBe(409);
    expect(await stillRefused.text()).toContain("To make another, upgrade one, delete one, or wait for one to expire.");
    await remove(toFree);
    expect((await create(cookie)).status).toBe(303);
  });
});

describe("a host at the limit who holds prepaid events", () => {
  it("can create the event as a paid one, with one of them", async () => {
    const { email, cookie } = await hostWith(5);
    await giveCredits(email, 3);
    const page = await (await create(cookie)).text();
    expect(page).toContain("You have 3 prepaid events left, so you can also create this one as a paid event.");
    expect(page).toContain('<button type="submit" name="pay" value="prepaid">Create with 1 of your 3 prepaid events</button>');
    expect(page.indexOf(">Create event<"), "Enter sends the first button, which never spends anything").toBeLessThan(page.indexOf('value="prepaid"'));

    const created = await create(cookie, { pay: "prepaid" });
    expect(created.status).toBe(303);
    const id = createdId(created);
    expect(created.headers.get("location")).toBe(`/host/events/${id}?checkout=prepaid`);
    const stored = await env.DB.prepare("SELECT plan, expires_at, event_date FROM events WHERE id = ?").bind(id).first<{ plan: string; expires_at: number; event_date: string }>();
    expect(stored).toMatchObject({ plan: "paid", event_date: TODAY });
    expect(Math.round((stored!.expires_at - Date.now()) / DAY_MS)).toBe(90);
    expect((await creditsOf(email)).map((credit) => credit.event_id)).toEqual([id, null, null]);
    expect(await pageText(`/host/events/${id}?checkout=prepaid`, cookie)).toContain("You used a prepaid event. This event now has room for 5,000 photos.");
  });

  it("is never offered or charged one without asking", async () => {
    const { email, cookie } = await hostWith(4);
    await giveCredits(email, 1);
    expect(await pageText("/host/new", cookie)).not.toContain('value="prepaid"');
    const free = await create(cookie);
    expect(await planOf(createdId(free))).toBe("free");
    expect((await create(cookie)).status).toBe(409);
    expect((await creditsOf(email)).map((credit) => credit.event_id)).toEqual([null]);
  });

  it("makes one event from the last one when two are asked for at once", async () => {
    const { email, cookie } = await hostWith(5);
    await giveCredits(email, 1);
    const answers = await Promise.all([create(cookie, { pay: "prepaid" }), create(cookie, { pay: "prepaid" })]);
    expect(answers.map(({ status }) => status).sort()).toEqual([303, 409]);
    expect(await eventsOf(email)).toBe(6);
    const refused = answers.find(({ status }) => status === 409)!;
    const page = await refused.text();
    expect(page).toContain("You have no prepaid events left, so this one wasn’t created.");
    expect(page).toContain('value="One more"');
    expect(page).not.toContain('value="prepaid"');
  });

  it("can't spend another host's, even with room for a free event", async () => {
    const rich = await hostWith(0);
    await giveCredits(rich.email, 2);
    const { email, cookie } = await hostWith(0);
    const refused = await create(cookie, { pay: "prepaid" });
    expect(refused.status).toBe(409);
    const page = await refused.text();
    expect(page).toContain("You have no prepaid events left, so this one wasn’t created.");
    expect(page).not.toContain(AT_THE_LIMIT);
    expect(await eventsOf(email)).toBe(0);
    expect((await creditsOf(rich.email)).map((credit) => credit.event_id)).toEqual([null, null]);
  });
});
