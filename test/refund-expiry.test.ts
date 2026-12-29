import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freeAgainExpirySql } from "../src/core/event";
import { runExpiry } from "../src/index";
import { addEvent, chargeRefunded, checkoutDone, disputeClosed, eventSession, mailsTo, pageText, planOf, post, quiet, sendWebhook, signIn, stubStripe } from "./stripe-events";

const DAY_MS = 86_400_000;

let logs: ReturnType<typeof quiet>;
beforeEach(() => {
  logs = quiet();
});
afterEach(() => vi.restoreAllMocks());

const dayFromNow = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
const daysAfter = (date: string, days: number) => Date.parse(date) + days * DAY_MS;

type Stored = { plan: string; expires_at: number; extended: number; warned_60_at: number | null; warned_80_at: number | null };
const stored = async (id: number) => (await env.DB.prepare("SELECT plan, expires_at, extended, warned_60_at, warned_80_at FROM events WHERE id = ?").bind(id).first<Stored>())!;

type Dated = { daysAgo?: number; date?: string; endDate?: string | null };

async function paidEvent(name: string, { daysAgo = 40, date = dayFromNow(-35), endDate = null }: Dated = {}) {
  const email = `${name}@example.com`;
  const cookie = await signIn(email);
  const created = Date.now() - daysAgo * DAY_MS;
  const { id } = await addEvent(email, { event_date: date, end_date: endDate, created_at: created, expires_at: Math.max(created, Date.parse(endDate ?? date)) + 30 * DAY_MS });
  await sendWebhook(checkoutDone(eventSession(name, id)));
  expect(await planOf(id)).toBe("paid");
  return { id, email, cookie };
}

const pressRefund = (id: number, cookie: string) => post(`/host/events/${id}/refund`, cookie);

function at(time: number): void {
  vi.spyOn(Date, "now").mockReturnValue(time);
}

describe("when an event expires after a full refund", () => {
  const CREATED = Date.parse("2026-03-10T15:00:00Z");
  const REFUNDED = Date.parse("2026-05-20T09:30:00Z");
  const FAR = Date.parse("2030-01-01");
  type Refunded = { created?: number; date: string; endDate?: string; expires: number | null };
  const refundedExpiry = ({ created = CREATED, date, endDate, expires }: Refunded) =>
    env.DB.prepare(`SELECT ${freeAgainExpirySql("?")} AS expiry FROM (SELECT ? AS created_at, ? AS event_date, ? AS end_date, ? AS expires_at, NULL AS counted_last_day)`)
      .bind(REFUNDED, created, date, endDate ?? null, expires)
      .first<number>("expiry");

  it.each<[string, Refunded, number]>([
    ["30 days after the refund when the event is over", { date: "2026-05-01", expires: FAR }, REFUNDED + 30 * DAY_MS],
    ["30 days after the refund when it is on the day itself", { date: "2026-05-20", expires: FAR }, REFUNDED + 30 * DAY_MS],
    ["30 days after its date when that is still to come", { date: "2026-08-01", expires: FAR }, daysAfter("2026-08-01", 30)],
    ["30 days after its last day when it lasts several", { date: "2026-08-01", endDate: "2026-08-04", expires: FAR }, daysAfter("2026-08-04", 30)],
    ["30 days after the refund when its date is more than two years ahead", { date: "2028-03-11", expires: FAR }, REFUNDED + 30 * DAY_MS],
    ["on the date it already had when that is sooner", { date: "2026-05-01", expires: REFUNDED + 3 * DAY_MS }, REFUNDED + 3 * DAY_MS],
    ["90 days after it was made when no expiry is stored and that is sooner", { created: REFUNDED - 80 * DAY_MS, date: "2026-03-01", expires: null }, REFUNDED + 10 * DAY_MS],
  ])("%s", async (_, event, expected) => {
    expect(await refundedExpiry(event)).toBe(expected);
  });
});

describe("a refunded event", () => {
  const ways = {
    "our button": async (_: string, id: number, cookie: string) => expect((await pressRefund(id, cookie)).status).toBe(303),
    "a refund in Stripe": async (name: string) => expect(await sendWebhook(chargeRefunded(name))).toBe(204),
    "a lost dispute": async (name: string) => expect(await sendWebhook(disputeClosed(name))).toBe(204),
  };

  it.each(Object.entries(ways))("goes back to the free hosting time after %s, and leaves another host's event alone", async (way, giveBack) => {
    stubStripe();
    const name = `way_${way.replace(/\W/g, "_")}`;
    const { id, cookie } = await paidEvent(name);
    const other = await paidEvent(`${name}_other`);
    const otherBefore = await stored(other.id);
    await env.DB.prepare("UPDATE events SET warned_60_at = 1, warned_80_at = 1 WHERE id = ?").bind(id).run();

    const before = Date.now();
    await giveBack(name, id, cookie);
    const after = await stored(id);
    expect(after).toMatchObject({ plan: "free", warned_60_at: null, warned_80_at: null });
    expect(after.expires_at).toBeGreaterThanOrEqual(before + 30 * DAY_MS);
    expect(after.expires_at).toBeLessThanOrEqual(Date.now() + 30 * DAY_MS);
    expect(await stored(other.id)).toEqual(otherBefore);
  });

  it("counts from its last day when that is still to come", async () => {
    stubStripe();
    const endDate = dayFromNow(12);
    const { id, cookie } = await paidEvent("still_to_come", { daysAgo: 5, date: dayFromNow(10), endDate });
    expect((await stored(id)).expires_at).toBe(daysAfter(endDate, 90));
    await pressRefund(id, cookie);
    expect((await stored(id)).expires_at).toBe(daysAfter(endDate, 30));
    expect(logs.log.mock.calls.flat()).toContain(`refund of cs_still_to_come moved event ${id} back from paid to free, expiring ${dayFromNow(42)}T00:00:00.000Z`);
  });

  it("keeps a sooner date it already had, with the warnings already sent for it", async () => {
    stubStripe();
    const { id, cookie } = await paidEvent("sooner");
    const soon = Date.now() + 9 * DAY_MS;
    await env.DB.prepare("UPDATE events SET expires_at = ?, warned_60_at = 1, warned_80_at = 2 WHERE id = ?").bind(soon, id).run();
    await pressRefund(id, cookie);
    expect(await stored(id)).toMatchObject({ plan: "free", expires_at: soon, warned_60_at: 1, warned_80_at: 2 });
  });

  it("moves once, however often Stripe repeats the refund", async () => {
    stubStripe();
    const { id, email, cookie } = await paidEvent("repeated");
    await pressRefund(id, cookie);
    const { expires_at } = await stored(id);
    await sendWebhook(chargeRefunded("repeated"));
    at(Date.now() + 5 * DAY_MS);
    await Promise.all([sendWebhook(chargeRefunded("repeated")), sendWebhook(disputeClosed("repeated")), sendWebhook(checkoutDone(eventSession("repeated", id)))]);
    expect(await stored(id)).toMatchObject({ plan: "free", expires_at });
    expect(mailsTo(email)).toHaveLength(1);
  });

  it("moves once and sends one email when the button and Stripe's webhooks arrive together", async () => {
    stubStripe();
    const { id, email, cookie } = await paidEvent("together");
    await Promise.all([pressRefund(id, cookie), sendWebhook(chargeRefunded("together")), sendWebhook(chargeRefunded("together"))]);
    expect(await planOf(id)).toBe("free");
    expect(mailsTo(email)).toHaveLength(1);
  });

  it("isn't moved, and nobody is emailed, by a refund that comes before its payment", async () => {
    const { id, email } = await (async () => {
      const address = "too-early@example.com";
      return { ...(await addEvent(address)), email: address };
    })();
    const session = eventSession("too_early", id);
    stubStripe({ sessions: [session] });
    const before = await stored(id);
    await sendWebhook(chargeRefunded("too_early"));
    await sendWebhook(checkoutDone(session));
    await sendWebhook(chargeRefunded("too_early"));
    expect(await stored(id)).toEqual(before);
    expect(mailsTo(email)).toEqual([]);
  });

  it("goes back to free when its payment lands while we ask Stripe what was refunded", async () => {
    const email = "crossing@example.com";
    const { id } = await addEvent(email, { event_date: dayFromNow(-35), created_at: Date.now() - 40 * DAY_MS });
    const session = eventSession("crossing", id);
    stubStripe({
      lookup: async () => {
        expect(await sendWebhook(checkoutDone(session))).toBe(204);
        expect(await planOf(id)).toBe("paid");
        return Response.json({ data: [session] });
      },
    });
    expect(await sendWebhook(chargeRefunded("crossing"))).toBe(204);
    expect(await planOf(id)).toBe("free");
    expect(mailsTo(email)).toHaveLength(1);
    await sendWebhook(checkoutDone(session));
    await sendWebhook(chargeRefunded("crossing"));
    expect(await planOf(id)).toBe("free");
    expect(mailsTo(email)).toHaveLength(1);
  });

  it("gets the paid hosting time back when it is paid for again", async () => {
    stubStripe();
    const date = dayFromNow(-3);
    const { id, cookie } = await paidEvent("again", { daysAgo: 10, date });
    expect((await stored(id)).expires_at).toBe(daysAfter(date, 90));
    await pressRefund(id, cookie);
    expect((await stored(id)).expires_at).toBeLessThan(daysAfter(date, 90));
    await sendWebhook(checkoutDone(eventSession("again_later", id)));
    expect(await stored(id)).toMatchObject({ plan: "paid", expires_at: daysAfter(date, 90) });
    await sendWebhook(chargeRefunded("again"));
    expect(await stored(id)).toMatchObject({ plan: "paid", expires_at: daysAfter(date, 90) });
  });

  it.each<[string, number | null]>([
    ["its date", Date.now() + 200 * DAY_MS],
    ["having no stored date", null],
  ])("left on an old paid size keeps %s, and its host isn't told it is free", async (_, expires) => {
    stubStripe();
    const name = `old_size_${expires}`;
    const email = `${name}@example.com`;
    const { id } = await addEvent(email, { plan: "guests_50", expires_at: expires });
    await env.DB.batch([
      env.DB.prepare("INSERT INTO payments (stripe_session_id, event_id, plan, amount, currency, applied, created_at) VALUES (?, ?, 'guests_50', 249, 'usd', 1, ?)").bind(`cs_${name}`, id, Date.now()),
      env.DB.prepare("INSERT INTO payment_refunds (stripe_session_id, payment_intent, plan_before) VALUES (?, ?, 'guests_25')").bind(`cs_${name}`, `pi_${name}`),
    ]);
    expect(await sendWebhook(chargeRefunded(name))).toBe(204);
    expect(await stored(id)).toMatchObject({ plan: "guests_25", expires_at: expires });
    expect(mailsTo(email)).toEqual([]);
  });
});

describe("an extended event that is refunded", () => {
  async function extendedAndRefunded(name: string) {
    stubStripe();
    const event = await paidEvent(name, { daysAgo: 10, date: dayFromNow(-8) });
    const { expires_at } = await stored(event.id);
    expect((await post(`/host/events/${event.id}/extend`, event.cookie)).status).toBe(303);
    expect((await stored(event.id)).expires_at).toBe(expires_at + 30 * DAY_MS);
    const before = Date.now();
    await pressRefund(event.id, event.cookie);
    expect((await stored(event.id)).expires_at - before).toBeLessThan(30 * DAY_MS + 60_000);
    return event;
  }

  it("loses the extra days, and can't get them again by paying again", async () => {
    const { id, cookie } = await extendedAndRefunded("extended");
    await sendWebhook(checkoutDone(eventSession("extended_again", id)));
    const { plan, expires_at } = await stored(id);
    expect(plan).toBe("paid");
    expect((await post(`/host/events/${id}/extend`, cookie)).status).toBe(409);
    expect((await stored(id)).expires_at).toBe(expires_at);
  });
});

describe("the emails after a refund", () => {
  it("tell the host the event is free again, when the photos go and how to keep them", async () => {
    stubStripe();
    const date = dayFromNow(4);
    const { id, email, cookie } = await paidEvent("told", { daysAgo: 2, date });
    await pressRefund(id, cookie);
    const [mail, ...others] = mailsTo(email);
    expect(others).toEqual([]);
    const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(daysAfter(date, 30));
    expect(mail!.subject).toContain("Free again");
    expect(mail!.subject).toContain(day);
    expect(mail!.text).toContain('Your payment for "Gala" was refunded, so it’s a free event again.');
    expect(mail!.text).toMatch(new RegExp(`deleted for good on [A-Za-z]* ?${day}`));
    expect(mail!.text).toMatch(/\/download\/[0-9a-f]{32}\.zip/);
    expect(mail!.text).toContain(`/host/events/${id}/upgrade`);
    expect(mail!.text).toContain("A paid event is kept for 90 days after its last day.");
  });

  it("warn again 7 and 2 days before the new date, even when the old one was warned about", async () => {
    stubStripe();
    const { id, email, cookie } = await paidEvent("warned_again");
    await env.DB.prepare("UPDATE events SET warned_60_at = 1, warned_80_at = 1 WHERE id = ?").bind(id).run();
    await pressRefund(id, cookie);
    const { expires_at } = await stored(id);
    const sentBy = async (time: number) => {
      await runExpiry(env, time);
      return mailsTo(email).length;
    };
    expect(await sentBy(expires_at - 7 * DAY_MS - 1)).toBe(1);
    expect(await sentBy(expires_at - 7 * DAY_MS)).toBe(2);
    expect(await sentBy(expires_at - 2 * DAY_MS - 1)).toBe(2);
    expect(await sentBy(expires_at - 2 * DAY_MS)).toBe(3);
    await runExpiry(env, expires_at);
    expect(await planOf(id)).toBeNull();
  });

  it.each([
    ["is refused", () => new Response("no", { status: 500 })],
    ["can't be sent at all", () => { throw new Error("network down"); }],
  ])("don't undo or repeat the refund when one %s", async (how, email) => {
    const calls = stubStripe({ email });
    const name = `unsent_${how.length}`;
    const event = await paidEvent(name);
    expect((await pressRefund(event.id, event.cookie)).headers.get("location")).toBe(`/host/events/${event.id}?refunded`);
    const after = await stored(event.id);
    expect(after.plan).toBe("free");
    expect(await sendWebhook(chargeRefunded(name))).toBe(204);
    expect(await stored(event.id)).toEqual(after);
    expect(calls.filter(({ path }) => path === "/v1/refunds")).toHaveLength(1);

    const inStripe = await paidEvent(`${name}_stripe`);
    expect(await sendWebhook(chargeRefunded(`${name}_stripe`))).toBe(204);
    expect(await planOf(inStripe.id)).toBe("free");
    expect(logs.error.mock.calls.flat().join("\n")).toContain("event-refunded");
    expect(logs.error.mock.calls.flat().join("\n")).not.toContain(event.email);
  });

  it("aren't sent for an event that has already expired", async () => {
    stubStripe();
    const { id, email } = await paidEvent("already_over");
    const past = Date.now() - 1;
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(past, id).run();
    await sendWebhook(disputeClosed("already_over"));
    expect(await stored(id)).toMatchObject({ plan: "free", expires_at: past });
    expect(mailsTo(email)).toEqual([]);
  });
});

describe("the refund sheet", () => {
  const sheetOf = (page: string) => page.slice(page.indexOf('id="refund-sheet"'), page.indexOf("</dialog>", page.indexOf('id="refund-sheet"')));
  const keptLine = (page: string) => page.match(/Photos are kept until ([^<]+)\.<\/p>/)?.[1];

  it("names the date the photos would go, and that is the date they get", async () => {
    stubStripe();
    const { id, cookie } = await paidEvent("sheet_date", { daysAgo: 3, date: dayFromNow(20) });
    const page = await pageText(`/host/events/${id}`, cookie);
    const paidUntil = keptLine(page);
    const [, promised, instead] = sheetOf(page).match(/deleted on ([^,]+), not ([^,]+)\./) ?? [];
    expect(instead).toBe(paidUntil);
    await pressRefund(id, cookie);
    const after = await pageText(`/host/events/${id}?refunded`, cookie);
    expect(keptLine(after)).toBe(promised);
    expect(promised).not.toBe(paidUntil);
  });

  it("says the date stays when it is already sooner", async () => {
    stubStripe();
    const { id, cookie } = await paidEvent("sheet_sooner");
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() + 9 * DAY_MS, id).run();
    const page = await pageText(`/host/events/${id}`, cookie);
    expect(sheetOf(page)).toContain(`it and its photos are still deleted on ${keptLine(page)}.`);
  });
});
