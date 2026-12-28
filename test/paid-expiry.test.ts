import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runExpiry } from "../src/index";
import { addEvent, checkoutDone, eventSession, pageText, quiet, sendWebhook, signIn } from "./stripe-events";

const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => void quiet());
afterEach(() => vi.restoreAllMocks());

const makeFreeEvent = async (host: string, createdAt: number) => (await addEvent(host, { event_date: "2099-06-01", created_at: createdAt, expires_at: createdAt + 30 * DAY })).id;

async function pay(eventId: number) {
  expect(await sendWebhook(checkoutDone(eventSession(`expiry_${eventId}`, eventId)))).toBe(204);
}

async function exists(id: number) {
  return (await env.DB.prepare("SELECT id FROM events WHERE id = ?").bind(id).first()) !== null;
}

type SentEmail = { to?: string; text: string };

function emailsTo(spy: { mock: { calls: unknown[][] } }, host: string): SentEmail[] {
  const sent = spy.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit | undefined)?.body ?? "{}")) as SentEmail);
  return sent.filter((email) => email.to === host);
}

describe("paid event expiry", () => {
  it("keeps a paid event for 90 days after creation and shows the new expiry to the host", async () => {
    const host = "paid-expiry-show@example.com";
    const cookie = await signIn(host);
    const created = Date.now();
    const id = await makeFreeEvent(host, created);
    await pay(id);
    const row = await env.DB.prepare("SELECT expires_at FROM events WHERE id = ?").bind(id).first<{ expires_at: number }>();
    expect(row!.expires_at).toBe(created + 90 * DAY);

    expect(await pageText(`/host/events/${id}`, cookie)).toMatch(/(89|90) days left/);
    expect(await pageText("/host", cookie)).toContain('<small class="plan">Paid</small>');
  });

  it("does not delete a paid event at 31 days, and deletes it after 90", async () => {
    const created = Date.now();
    const id = await makeFreeEvent("paid-expiry-delete@example.com", created);
    await pay(id);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 200 }));
    await runExpiry(env, created + 31 * DAY);
    expect(await exists(id)).toBe(true);
    await runExpiry(env, created + 89 * DAY);
    expect(await exists(id)).toBe(true);
    await runExpiry(env, created + 91 * DAY);
    expect(await exists(id)).toBe(false);
  });

  it("deletes the event's payment records along with the event", async () => {
    const created = Date.now();
    const id = await makeFreeEvent("paid-expiry-payments@example.com", created);
    const other = await makeFreeEvent("paid-expiry-payments-other@example.com", created + 200 * DAY);
    await pay(id);
    await pay(other);
    const paymentsOf = async (eventId: number) => (await env.DB.prepare("SELECT stripe_session_id FROM payments WHERE event_id = ?").bind(eventId).all()).results.length;
    expect(await paymentsOf(id)).toBe(1);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 200 }));
    await runExpiry(env, created + 91 * DAY);
    expect(await exists(id)).toBe(false);
    expect(await paymentsOf(id)).toBe(0);
    expect(await paymentsOf(other)).toBe(1);
  });

  it("warns the host of a paid event at 60 and 80 days, not at 23 and 28 like a free one", async () => {
    const host = "paid-expiry-warn@example.com";
    const created = Date.now();
    const id = await makeFreeEvent(host, created);
    await pay(id);
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 200 }));
    await runExpiry(env, created + 23 * DAY);
    await runExpiry(env, created + 28 * DAY);
    await runExpiry(env, created + 59 * DAY);
    expect(emailsTo(spy, host)).toHaveLength(0);

    await runExpiry(env, created + 60 * DAY);
    await runExpiry(env, created + 61 * DAY);
    expect(emailsTo(spy, host)).toHaveLength(1);
    expect(emailsTo(spy, host)[0]!.text).toContain("expires in 30 days");

    await runExpiry(env, created + 80 * DAY);
    await runExpiry(env, created + 81 * DAY);
    expect(emailsTo(spy, host)).toHaveLength(2);
    expect(emailsTo(spy, host)[1]!.text).toContain("expires in 10 days");
    expect(await exists(id)).toBe(true);
  });

  it("warns again before the new expiry when a free event that was already warned is paid for", async () => {
    const host = "paid-expiry-rewarn@example.com";
    const created = Date.now() - 24 * DAY;
    const id = await makeFreeEvent(host, created);
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 200 }));
    await runExpiry(env, created + 24 * DAY);
    expect(emailsTo(spy, host)).toHaveLength(1);
    spy.mockRestore();

    await pay(id);
    const again = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 200 }));
    await runExpiry(env, created + 29 * DAY);
    expect(emailsTo(again, host)).toHaveLength(0);
    await runExpiry(env, created + 60 * DAY);
    expect(emailsTo(again, host)).toHaveLength(1);
  });
});
