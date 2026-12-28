import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addEvent, addPhotos, chargeRefunded, checkoutDone, eventSession, pageText, photosOf, planOf, post, quiet, refundsIn, sendWebhook, signIn, stubStripe } from "./stripe-events";

const DAY_MS = 86_400_000;

beforeEach(() => void quiet());
afterEach(() => vi.restoreAllMocks());

async function paidEvent(name: string, paidDaysAgo = 0) {
  const email = `${name}@example.com`;
  const cookie = await signIn(email);
  const { id, token } = await addEvent(email);
  await sendWebhook(checkoutDone(eventSession(name, id)));
  await env.DB.prepare("UPDATE payments SET created_at = created_at - ? WHERE stripe_session_id = ?").bind(paidDaysAgo * DAY_MS, `cs_${name}`).run();
  return { id, token, cookie };
}

const refund = (id: number, cookie: string) => post(`/host/events/${id}/refund`, cookie);

describe("refunding an event from its page", () => {
  it("gives the whole payment back, takes the event to free and keeps all its photos", async () => {
    const calls = stubStripe();
    const { id, cookie } = await paidEvent("self_refund");
    await addPhotos(id, 900);
    expect(await pageText(`/host/events/${id}`, cookie)).toContain("full refund for 14 more days");

    const res = await refund(id, cookie);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/host/events/${id}?refunded`);
    expect(calls.map(({ sent }) => sent)).toEqual([{ payment_intent: "pi_self_refund", reason: "requested_by_customer" }]);
    expect(await planOf(id)).toBe("free");
    expect(await photosOf(id)).toBe(900);

    const page = await pageText(`/host/events/${id}?refunded`, cookie);
    expect(page).toContain("Your refund is on its way.");
    expect(page).toContain("This event holds 900 photos, and a free event has room for 200. They all stay until the event expires.");
    expect(page).not.toContain('id="refund-sheet"');

    expect(await sendWebhook(chargeRefunded("self_refund"))).toBe(204);
    expect(await planOf(id)).toBe("free");
  });

  it("refunds once when it is tapped twice", async () => {
    const calls = stubStripe();
    const { id, cookie } = await paidEvent("double_tap");
    expect((await refund(id, cookie)).status).toBe(303);
    expect((await refund(id, cookie)).status).toBe(400);
    expect(refundsIn(calls)).toHaveLength(1);
  });

  it("is offered until 14 days after paying", async () => {
    const calls = stubStripe();
    const lastDay = await paidEvent("day_13", 13.5);
    expect(await pageText(`/host/events/${lastDay.id}`, lastDay.cookie)).toContain("full refund for 1 more day.");
    expect((await refund(lastDay.id, lastDay.cookie)).status).toBe(303);

    const tooLate = await paidEvent("day_14", 14);
    expect(await pageText(`/host/events/${tooLate.id}`, tooLate.cookie)).not.toContain('id="refund-sheet"');
    const refused = await refund(tooLate.id, tooLate.cookie);
    expect(refused.status).toBe(400);
    expect(await refused.text()).toBe("This event can’t be refunded. An event is refunded only within 14 days of paying for it.");
    expect(await planOf(tooLate.id)).toBe("paid");
    expect(refundsIn(calls)).toHaveLength(1);
  });

  it("leaves the event paid when Stripe can't make the refund", async () => {
    stubStripe({ refund: () => Response.json({ error: { type: "api_error" } }, { status: 500 }) });
    const { id, cookie } = await paidEvent("stripe_down");
    const res = await refund(id, cookie);
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("Your event is still paid for. Try again in a moment.");
    expect(await planOf(id)).toBe("paid");
  });

  it("isn't offered on an event paid for with a pack, or never paid for", async () => {
    const calls = stubStripe();
    const email = "pack-event@example.com";
    const cookie = await signIn(email);
    const { id } = await addEvent(email);
    await env.DB.prepare("INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_pack_event', 1, ?, 'paid', ?)").bind(email, Date.now()).run();
    expect((await refund(id, cookie)).status).toBe(400);
    expect((await post(`/host/events/${id}/use-prepaid`, cookie)).status).toBe(303);
    expect(await pageText(`/host/events/${id}`, cookie)).not.toContain('id="refund-sheet"');
    expect((await refund(id, cookie)).status).toBe(400);
    expect(await planOf(id)).toBe("paid");
    expect(calls).toEqual([]);
  });

  it("is only for the event's own host", async () => {
    const calls = stubStripe();
    const { id } = await paidEvent("someone_elses");
    expect((await refund(id, await signIn("stranger@example.com"))).status).toBe(404);
    expect((await refund(id, "")).status).toBe(302);
    expect(await planOf(id)).toBe("paid");
    expect(calls).toEqual([]);
  });

  it("leaves paid settings on, so nothing private opens up, and lets the host turn each one off", async () => {
    stubStripe();
    const { id, cookie } = await paidEvent("settings_on");
    const turnOn = [["password", { protect: "1", password: "open sesame" }], ["invite-only", { invite_only: "1" }], ["reveal", { reveal: "never" }], ["approval", { approval: "1" }], ["flag-photos", { flag_photos: "1" }]] as const;
    const turnOff = [["password", {}], ["invite-only", {}], ["reveal", { reveal: "now" }], ["approval", { approval: "0" }], ["flag-photos", { flag_photos: "0" }]] as const;
    const sheets = ["join-sheet", "reveal-sheet", "approval-sheet", "flag-photos-sheet"];
    const settings = () => pageText(`/host/events/${id}/settings`, cookie);
    const edit = () => pageText(`/host/events/${id}/edit`, cookie);
    const stored = () => env.DB.prepare("SELECT password_hash IS NOT NULL AS password, invite_only, reveal_mode, approval_required, flag_photos FROM events WHERE id = ?").bind(id).first();
    for (const [path, form] of turnOn) expect((await post(`/host/events/${id}/${path}`, cookie, form)).status, path).toBe(303);
    const isOn = { password: 1, invite_only: 1, reveal_mode: "never", approval_required: 1, flag_photos: 1 };
    expect(await stored()).toEqual(isOn);

    expect((await refund(id, cookie)).status).toBe(303);
    expect(await planOf(id)).toBe("free");
    expect(await stored()).toEqual(isOn);
    const [settingsPage, editPage] = [await settings(), await edit()];
    for (const sheet of sheets) expect(settingsPage, sheet).toContain(`<dialog id="${sheet}"`);
    for (const control of ['data-sheet="join-sheet"', '<dialog id="join-sheet"', 'data-sheet="reveal-sheet"', 'name="approval"', 'name="flag_photos"']) expect(editPage, control).toContain(control);

    for (const [path, form] of turnOff) expect((await post(`/host/events/${id}/${path}`, cookie, form)).status, path).toBe(303);
    expect(await stored()).toEqual({ password: 0, invite_only: 0, reveal_mode: "now", approval_required: 0, flag_photos: 0 });
    const after = await settings();
    for (const sheet of sheets) expect(after, sheet).not.toContain(sheet);
    for (const [path, form] of turnOn) expect((await post(`/host/events/${id}/${path}`, cookie, form)).status, path).toBe(403);
  });
});
