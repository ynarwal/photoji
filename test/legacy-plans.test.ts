import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { signedGuestCookie } from "./guest-cookie";
import { addEvent, addPhotos, chargeRefunded, creditsOf, pageText, photosOf, planOf, post, quiet, sendWebhook, signIn, stubStripe } from "./stripe-events";

const OLD_PLANS = ["guests_25", "guests_50", "guests_100", "guests_250", "guests_500"];
const DAY_MS = 86_400_000;

afterEach(() => vi.restoreAllMocks());

async function giveCredits(email: string, sessionId: string, plan: string, events: number, daysAgo = 0) {
  const at = Date.now() - daysAgo * DAY_MS;
  const add = env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES (?, ?, ?, ?, ?)");
  await env.DB.batch([
    env.DB.prepare("INSERT INTO credit_payments (stripe_session_id, payment_intent) VALUES (?, ?)").bind(sessionId, sessionId.replace("cs_", "pi_")),
    ...Array.from({ length: events }, (_, i) => add.bind(sessionId, i + 1, email, plan, at)),
  ]);
}

describe.each(OLD_PLANS)("an event bought as %s", (plan) => {
  it("is a paid event, with nothing left to buy", async () => {
    const email = `old-event-${plan}@example.com`;
    const cookie = await signIn(email);
    const { id } = await addEvent(email, { plan });
    const page = await pageText(`/host/events/${id}`, cookie);
    expect(page).toContain("Paid plan");
    expect(page).toContain("<b>0</b> of 5,000 photos");
    expect(page).not.toContain('id="upgrade-sheet"');
    expect((await post(`/host/events/${id}/upgrade`, cookie)).status).toBe(400);
    expect(await planOf(id)).toBe(plan);
  });

  it("goes back to free, with its photos, when its old payment is refunded", async () => {
    quiet();
    const { id } = await addEvent(`old-refund-${plan}@example.com`, { plan });
    await addPhotos(id, 230);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO payments (stripe_session_id, event_id, plan, amount, currency, applied, created_at) VALUES (?, ?, ?, 249, 'usd', 1, ?)").bind(`cs_old_${plan}`, id, plan, Date.now()),
      env.DB.prepare("INSERT INTO payment_refunds (stripe_session_id, payment_intent, plan_before) VALUES (?, ?, 'free')").bind(`cs_old_${plan}`, `pi_old_${plan}`),
    ]);
    expect(await sendWebhook(chargeRefunded(`old_${plan}`, { metadata: {} }))).toBe(204);
    expect(await planOf(id)).toBe("free");
    expect(await photosOf(id)).toBe(230);
  });

  it("left prepaid events that each pay for one event of the new size", async () => {
    const email = `old-credit-${plan}@example.com`;
    const cookie = await signIn(email);
    const { id } = await addEvent(email);
    await giveCredits(email, `cs_credit_${plan}`, plan, 2);
    expect(await pageText("/host", cookie)).toContain("2 prepaid events left");
    expect((await post(`/host/events/${id}/use-prepaid`, cookie)).status).toBe(303);
    expect(await planOf(id)).toBe("paid");
    expect(await creditsOf(email)).toEqual([expect.objectContaining({ plan, event_id: id }), expect.objectContaining({ plan, event_id: null })]);
  });
});

it("stays paid when the first of two old payments is refunded, since the second still holds", async () => {
  const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { id } = await addEvent("old-two-payments@example.com", { plan: "guests_50" });
  const pay = env.DB.prepare("INSERT INTO payments (stripe_session_id, event_id, plan, amount, currency, applied, created_at) VALUES (?, ?, ?, 249, 'usd', 1, 0)");
  const keep = env.DB.prepare("INSERT INTO payment_refunds (stripe_session_id, payment_intent, plan_before) VALUES (?, ?, ?)");
  await env.DB.batch([
    pay.bind("cs_old_first", id, "guests_25"),
    keep.bind("cs_old_first", "pi_old_first", "free"),
    pay.bind("cs_old_second", id, "guests_50"),
    keep.bind("cs_old_second", "pi_old_second", "guests_25"),
  ]);
  expect(await sendWebhook(chargeRefunded("old_first"))).toBe(204);
  expect(await planOf(id)).toBe("guests_50");
  expect(warned).toHaveBeenCalledWith(expect.stringContaining(`refund of cs_old_first left event ${id} on guests_50`));
});

it("counts prepaid events of every old size together, and spends the oldest first", async () => {
  const email = "old-credits-mixed@example.com";
  const cookie = await signIn(email);
  await giveCredits(email, "cs_mixed_old", "guests_25", 1, 20);
  await giveCredits(email, "cs_mixed_new", "paid", 3);
  expect(await pageText("/host", cookie)).toContain("4 prepaid events left");
  const { id } = await addEvent(email);
  await post(`/host/events/${id}/use-prepaid`, cookie);
  expect((await creditsOf(email)).filter((credit) => credit.event_id === id)).toEqual([{ stripe_session_id: "cs_mixed_old", plan: "guests_25", event_id: id }]);
});

it("refunds an unused pack of an old size like any other, within 14 days", async () => {
  const calls = stubStripe();
  const email = "old-pack-refund@example.com";
  const cookie = await signIn(email);
  await giveCredits(email, "cs_old_pack", "guests_250", 5, 3);
  await giveCredits(email, "cs_late_pack", "guests_250", 5, 15);
  const packs = await pageText("/host/packs", cookie);
  expect([...packs.matchAll(/name="pack" value="([^"]*)"/g)].map((match) => match[1])).toEqual(["cs_old_pack"]);
  expect((await post("/host/packs/refund", cookie, { pack: "cs_late_pack" })).status).toBe(400);
  expect((await post("/host/packs/refund", cookie, { pack: "cs_old_pack" })).status).toBe(303);
  expect(calls.map(({ path, sent }) => [path, sent.payment_intent])).toEqual([["/v1/refunds", "pi_old_pack"]]);
  expect(await creditsOf(email)).toHaveLength(5);
});

it("keeps an event from before there were prices without any limit, or anything to buy", async () => {
  const email = "before-prices@example.com";
  const cookie = await signIn(email);
  const { id } = await addEvent(email, { plan: "before_pricing" });
  const page = await pageText(`/host/events/${id}`, cookie);
  expect(page).not.toContain('id="upgrade-sheet"');
  expect(page).not.toMatch(/of (200|5,000) photos/);
  expect((await post(`/host/events/${id}/upgrade`, cookie)).status).toBe(400);
  expect(await planOf(id)).toBe("before_pricing");
});

it("shows everyone the photos that were held for a host when plans counted guests", async () => {
  const { id, token } = await addEvent("once-held@example.com");
  await env.DB.batch([
    env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, held) VALUES ('once-held', ?, 'Zoe', 'image/jpeg', 1, 1)").bind(id),
    env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, held, approved, flag) VALUES ('once-held-flagged', ?, 'Zoe', 'image/jpeg', 1, 1, 0, 'nudity')").bind(id),
  ]);
  const page = await pageText(`/e/${token}`, `guest_name=Ann; ${await signedGuestCookie(token, crypto.randomUUID())}`);
  expect(page).toContain("/photos/once-held/thumb");
  expect(page).not.toContain("/photos/once-held-flagged/");
});
