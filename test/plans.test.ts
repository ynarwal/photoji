import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { Plan } from "../src/core/event";
import { runExpiry } from "../src/index";
import { canUpgrade, checkoutReturn, nearPhotoLimit, parsePlan, photoLimit, photoTicks, planComesFirst, planName, prepaidLine } from "../src/features/plans/plan";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";
import { addEvent, ORIGIN, pageText, planOf, signIn } from "./stripe-events";
import { TODAY } from "./today";

const RETIRED = ["guests_25", "guests_50", "guests_100", "guests_250", "guests_500"] as const;
const PLANS: Plan[] = ["before_pricing", "free", "paid", ...RETIRED];

describe("what each plan holds", () => {
  it("is 200 photos on a free event, and 5,000 on a paid one, however it was bought", () => {
    expect(photoLimit("free")).toBe(200);
    for (const plan of ["paid", ...RETIRED] as const) expect(photoLimit(plan), plan).toBe(5_000);
    expect(photoLimit("before_pricing")).toBeNull();
  });

  it("reads every plan an event can be stored with, and nothing else", () => {
    for (const plan of PLANS) expect(parsePlan(plan)).toBe(plan);
    for (const other of ["guests_1000", "FREE", "", null, 200]) expect(parsePlan(other)).toBeNull();
  });

  it("is named to the photographer, and only a free one can be upgraded", () => {
    expect(PLANS.filter((plan) => canUpgrade(plan))).toEqual(["free"]);
    expect([planName("free"), planName("paid"), planName("guests_100"), planName("before_pricing")]).toEqual(["Free", "Paid", "Paid", null]);
  });

  it("is nearly full at 80%", () => {
    expect([nearPhotoLimit(200), nearPhotoLimit(5_000)]).toEqual([160, 4_000]);
  });
});

describe("the row of marks", () => {
  const filled = (photos: number, limit: number) => photoTicks(photos, limit).filter(Boolean).length;

  it("shares 50 marks: the first photo fills one, and the last only fills with the last photo", () => {
    for (const limit of [200, 5_000]) {
      expect(photoTicks(0, limit)).toHaveLength(50);
      expect([0, 1, limit / 2, limit - 1, limit].map((photos) => filled(photos, limit)), String(limit)).toEqual([0, 1, 25, 49, 50]);
    }
  });

  it("stays full, and no longer, past the limit", () => {
    expect(photoTicks(230, 200)).toEqual(Array(50).fill(true));
  });
});

describe("coming back to the event page", () => {
  const params = (query: string) => new URLSearchParams(query);

  it("says what happened only when there is something to say", () => {
    expect(checkoutReturn("free", params("checkout=done"))).toBe("confirming");
    expect(checkoutReturn("paid", params("checkout=done"))).toBe("upgraded");
    expect(checkoutReturn("paid", params("checkout=prepaid"))).toBe("prepaid");
    expect(checkoutReturn("free", params("refunded"))).toBe("refunded");
    expect(checkoutReturn("paid", params("refunded"))).toBeNull();
    expect(checkoutReturn("paid", params("checkout=other"))).toBeNull();
    expect(checkoutReturn("free", params(""))).toBeNull();
  });

  it("puts the plan first when the event is filling up, or the photographer is back from paying", () => {
    expect([159, 160].map((photos) => planComesFirst("free", photos, null))).toEqual([false, true]);
    expect([3_999, 4_000].map((photos) => planComesFirst("paid", photos, null))).toEqual([false, true]);
    expect(planComesFirst("paid", 0, "upgraded")).toBe(true);
    expect(planComesFirst("before_pricing", 90_000, null)).toBe(false);
  });
});

it("counts prepaid events in words, and says nothing at none", () => {
  expect([0, 1, 5].map(prepaidLine)).toEqual([null, "1 prepaid event left", "5 prepaid events left"]);
});

describe("a new event", () => {
  it("is free, however many guests add photos", async () => {
    const email = "plans-new@example.com";
    const cookie = await signIn(email);
    const created = await exports.default.fetch(`${ORIGIN}/host`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams({ name: "Plan party", date: TODAY, mode: "everyone" }) });
    expect(created.status).toBe(303);
    const event = await env.DB.prepare("SELECT id, share_token, plan FROM events WHERE host_email = ?").bind(email).first<{ id: number; share_token: string; plan: string }>();
    expect(event!.plan).toBe("free");
    for (let guest = 0; guest < 12; guest++) {
      const body = new FormData();
      body.append("original", new File([imageOfSize("image/jpeg", 20 + guest)], "a.jpg", { type: "image/jpeg" }));
      body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
      const guestCookie = `guest_name=G${guest}; ${await signedGuestCookie(event!.share_token, crypto.randomUUID())}`;
      expect((await exports.default.fetch(`${ORIGIN}/e/${event!.share_token}/photos`, { method: "POST", body, headers: { cookie: guestCookie } })).status).toBe(201);
    }
    const page = await pageText(`/host/events/${event!.id}`, cookie);
    expect(page).toContain('<span class="guest-count">12 guests</span>');
    expect(page).toContain("<b>12</b> of 200 photos");
    expect(await planOf(event!.id)).toBe("free");
    const everyoneSees = await pageText(`/e/${event!.share_token}`, `guest_name=Zed; ${await signedGuestCookie(event!.share_token, crypto.randomUUID())}`);
    expect(everyoneSees).toContain("12 photos");
  });

  it("forgets who its guests were when it expires", async () => {
    const { id } = await addEvent("plans-expiry@example.com", { event_date: "2026-06-01", expires_at: Date.now() - 1000 });
    await env.DB.prepare("INSERT INTO event_guests (event_id, guest_id, counted_at) VALUES (?, 'ivy', 1)").bind(id).run();
    await runExpiry(env);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM event_guests WHERE event_id = ?").bind(id).first("n")).toBe(0);
  });
});
