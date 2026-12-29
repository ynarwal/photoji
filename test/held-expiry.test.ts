import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatEventDate, runExpiry } from "../src/index";
import { addEvent, addPhotos, checkoutDone, eventSession, pageText, planOf, post, quiet, sendWebhook, signIn, stubStripe } from "./stripe-events";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

beforeEach(() => {
  quiet();
});
afterEach(() => vi.restoreAllMocks());

const dayFromNow = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
const daysAfter = (date: string, days: number) => Date.parse(date) + days * DAY_MS;

type Stored = { event_date: string; end_date: string | null; expires_at: number; warned_60_at: number | null; warned_80_at: number | null };
const stored = async (id: number) => (await env.DB.prepare("SELECT event_date, end_date, expires_at, warned_60_at, warned_80_at FROM events WHERE id = ?").bind(id).first<Stored>())!;
const expiryOf = async (id: number) => (await stored(id)).expires_at;

async function addPending(id: number, count: number, { createdAt = Date.now(), freedAt = null }: { createdAt?: number; freedAt?: number | null } = {}): Promise<void> {
  const add = env.DB.prepare("INSERT INTO pending_uploads (id, event_id, guest_id, content_type, created_at, room_freed_at) VALUES (?, ?, 'g', 'image/jpeg', ?, ?)");
  await env.DB.batch(Array.from({ length: count }, () => add.bind(crypto.randomUUID(), id, createdAt, freedAt)));
}

type Held = { photos?: number; date?: string; endDate?: string | null; plan?: "free" | "paid"; expires?: number };

async function heldEvent({ photos = 11, date = dayFromNow(0), endDate = null, plan = "free", expires = daysAfter(endDate ?? date, plan === "free" ? 30 : 90) }: Held = {}) {
  const email = `held_${crypto.randomUUID()}@example.com`;
  const cookie = await signIn(email);
  const { id } = await addEvent(email, { event_date: date, end_date: endDate, plan, created_at: Date.now() - 5 * DAY_MS, expires_at: expires });
  await env.DB.prepare("UPDATE events SET warned_60_at = 1, warned_80_at = 2 WHERE id = ?").bind(id).run();
  await addPhotos(id, photos);
  const moveTo = async (newDate: string, newEnd = "") => {
    const saved = await post(`/host/events/${id}/details`, cookie, { name: "Party", date: newDate, end_date: newEnd });
    expect(saved.status).toBe(303);
  };
  return { id, email, cookie, moveTo, expires };
}

describe("changing the date of an event with more than 10 photos", () => {
  it.each<["free" | "paid"]>([["free"], ["paid"]])("shows the new date of a %s event, but leaves its deletion date and warnings where they are", async (plan) => {
    const { id, moveTo, expires } = await heldEvent({ plan });
    await moveTo(dayFromNow(300), dayFromNow(305));
    expect(await stored(id)).toEqual({ event_date: dayFromNow(300), end_date: dayFromNow(305), expires_at: expires, warned_60_at: 1, warned_80_at: 2 });
  });

  it("never moves the deletion date later, whichever way the date goes and however often", async () => {
    const { id, moveTo, expires } = await heldEvent({ date: dayFromNow(3), endDate: dayFromNow(6) });
    for (const days of [300, 1, 700, -20, 40, 6]) {
      await moveTo(dayFromNow(days));
      expect(await expiryOf(id), `${days} days`).toBe(expires);
    }
  });

  it("keeps the later deletion date an event dated far ahead already had", async () => {
    const { id, moveTo, expires } = await heldEvent({ date: dayFromNow(400), photos: 60 });
    await moveTo(dayFromNow(0));
    await moveTo(dayFromNow(600));
    expect(await expiryOf(id)).toBe(expires);
  });

  it.each<[string, number]>([["sooner", 9], ["later", 80]])("keeps a deletion date %s than the usual one", async (_, days) => {
    const { id, moveTo, expires } = await heldEvent({ expires: Date.now() + days * DAY_MS });
    await moveTo(dayFromNow(5));
    expect(await expiryOf(id)).toBe(expires);
  });

  it("counts photos still on their way to storage, but not those given up or older than an hour", async () => {
    const onTheirWay = await heldEvent({ photos: 6 });
    await addPending(onTheirWay.id, 5);
    await onTheirWay.moveTo(dayFromNow(300));
    expect(await expiryOf(onTheirWay.id)).toBe(onTheirWay.expires);

    const givenUp = await heldEvent({ photos: 6 });
    await addPending(givenUp.id, 5, { freedAt: Date.now() });
    await addPending(givenUp.id, 5, { createdAt: Date.now() - 61 * 60_000 });
    await givenUp.moveTo(dayFromNow(300));
    expect(await expiryOf(givenUp.id)).toBe(daysAfter(dayFromNow(300), 30));
  });

  it("still moves the deletion date with 10 photos, and again once photos are deleted back to 10", async () => {
    const { id, moveTo, expires } = await heldEvent({ photos: 10 });
    await moveTo(dayFromNow(300));
    expect(await expiryOf(id)).toBe(daysAfter(dayFromNow(300), 30));
    await moveTo(dayFromNow(0));
    const today = await expiryOf(id);
    expect(today - expires).toBeLessThan(DAY_MS);

    await addPhotos(id, 1);
    await moveTo(dayFromNow(300));
    expect(await expiryOf(id)).toBe(today);

    await env.DB.prepare("DELETE FROM photos WHERE rowid = (SELECT MAX(rowid) FROM photos WHERE event_id = ?)").bind(id).run();
    await moveTo(dayFromNow(200));
    expect(await expiryOf(id)).toBe(daysAfter(dayFromNow(200), 30));
  });

  it("changes nothing when only the name is saved, or on another event", async () => {
    const renamed = await heldEvent({ date: dayFromNow(20) });
    const other = await heldEvent({ date: dayFromNow(20) });
    const before = await env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(renamed.id).first();
    await renamed.moveTo(dayFromNow(20));
    expect(await env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(renamed.id).first()).toEqual({ ...before, name: "Party" });

    const otherBefore = await env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(other.id).first();
    await renamed.moveTo(dayFromNow(500));
    expect(await env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(other.id).first()).toEqual(otherBefore);
  });
});

describe("an event whose date moved after it held more than 10 photos", () => {
  it("isn't kept longer by the nightly job", async () => {
    stubStripe();
    const { id, moveTo, expires } = await heldEvent();
    await moveTo(dayFromNow(500));
    await runExpiry(env);
    expect(await expiryOf(id)).toBe(expires);
  });

  it("counts its paid days from the day it had, however often it is paid for and refunded", async () => {
    stubStripe();
    const { id, cookie, moveTo } = await heldEvent();
    const day = dayFromNow(0);
    await moveTo(dayFromNow(500));
    for (const name of ["held_first", "held_again"]) {
      await sendWebhook(checkoutDone(eventSession(name, id)));
      expect(await planOf(id)).toBe("paid");
      expect(await expiryOf(id)).toBe(daysAfter(day, 90));
      await moveTo(dayFromNow(name === "held_first" ? 600 : 700));
      const refunded = Date.now();
      expect((await post(`/host/events/${id}/refund`, cookie)).status).toBe(303);
      expect(await planOf(id)).toBe("free");
      expect(Math.abs((await expiryOf(id)) - (refunded + 30 * DAY_MS))).toBeLessThan(HOUR_MS);
    }
  });

  it("can still be extended once by 30 days, and a new date never adds to that", async () => {
    const { id, cookie, moveTo, expires } = await heldEvent({ plan: "paid" });
    await moveTo(dayFromNow(500));
    expect((await post(`/host/events/${id}/extend`, cookie)).status).toBe(303);
    expect(await expiryOf(id)).toBe(expires + 30 * DAY_MS);
    await post(`/host/events/${id}/extend`, cookie);
    await moveTo(dayFromNow(600));
    expect(await expiryOf(id)).toBe(expires + 30 * DAY_MS);
  });
});

it("is told on the pricing, terms and privacy pages", async () => {
  const words = async (path: string) => (await pageText(path, "")).replace(/\s+/g, " ");
  expect(await words("/pricing")).toContain("An event holds up to 10 photos until the day before its date, and moving the date to today opens it straight away. Once it holds more than 10, a new date no longer changes the day it’s deleted.");
  expect(await words("/terms")).toContain("Until the day before it starts, an event holds up to 10 photos, on either plan. Once it holds more, changing its date no longer changes the day it is deleted.");
  expect(await words("/privacy")).toContain("Once the event holds more than 10 photos, a new date no longer moves it.");
});

describe("the note beside the date", () => {
  const settings = async (photos: number) => {
    const { id, cookie, expires } = await heldEvent({ photos, date: dayFromNow(20) });
    return { text: await pageText(`/host/events/${id}/settings`, cookie), day: formatEventDate(new Date(expires).toISOString().slice(0, 10)) };
  };

  it("says a new date won't change the day the event is deleted, once it holds more than 10 photos", async () => {
    const { text, day } = await settings(11);
    expect(text).toContain(`This event has more than 10 photos, so a new date changes what guests see, but not the day it’s deleted. That stays ${day}.`);
    expect(text).not.toContain("The expiry date moves with the event’s last day");
  });

  it("says the deletion date moves while it holds 10 or fewer, and that this stops after 10", async () => {
    const { text } = await settings(10);
    expect(text).toContain("The expiry date moves with the event’s last day, earlier or later.");
    expect(text).toContain("Once the event holds more than 10 photos, a new date no longer changes the day it’s deleted.");
  });

  it("says neither when more than 100 photos fix the dates", async () => {
    const { text } = await settings(101);
    expect(text).toContain("so its dates are fixed.");
    expect(text).not.toContain("the day it’s deleted");
  });
});
