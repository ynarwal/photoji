import { env } from "cloudflare:test";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { addEvent, addPhotos, checkoutDone, eventSession, packSession, pageText, quiet, sendWebhook, signIn } from "./stripe-events";

const HOST = "plan-card@example.com";
const KEPT = "Photos are kept until Fri 14 Mar 2031.";
const PAID_NOTE = "Every paid feature is included, and there’s nothing more to pay.";
let cookie = "";

beforeAll(async () => {
  cookie = await signIn(HOST);
});
afterEach(() => vi.restoreAllMocks());

async function eventWith(plan: string, photos: number, columns: Record<string, number> = {}): Promise<number> {
  const { id } = await addEvent(HOST, { plan, event_date: "2030-06-01", expires_at: Date.UTC(2031, 2, 14, 12), ...columns });
  await addPhotos(id, photos);
  return id;
}

const words = (html: string) => html.replace(/<script.*?<\/script>/gs, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

async function planCard(id: number, search = "", country = "US") {
  const card = (await pageText(`/host/events/${id}${search}`, cookie, country)).split('<div class="sharecard upgrade-card">')[1]?.split("</div></section>")[0];
  if (card === undefined) throw new Error("The Share page has no plan card");
  const all = (pattern: RegExp) => [...card.matchAll(pattern)].map((match) => words(match[1]!));
  const marks = /<div class="ticks" aria-hidden="true">(.*?)<\/div>/s.exec(card)![1]!;
  return {
    heading: all(/<h2[^>]*>(.*?)<\/h2>/gs)[0],
    count: all(/<p class="count">(.*?)<\/p>/gs)[0],
    marks: marks.split('<i class="on">').length - 1,
    notes: all(/<p class="plan-note[^"]*"[^>]*>(.*?)<\/p>/gs),
    buttons: all(/<button[^>]*data-sheet="(?:upgrade|refund)-sheet">(.*?)<\/button>/gs),
  };
}

describe("the plan card on the Share page", () => {
  it("counts a free event's photos and offers the upgrade", async () => {
    expect(await planCard(await eventWith("free", 3))).toEqual({
      heading: "Free plan",
      count: "3 of 200 photos",
      marks: 1,
      notes: ["A free event has room for 200 photos and is kept for 30 days after its last day. Upgrade for up to 5,000 photos, every feature and 90 days.", KEPT],
      buttons: ["Upgrade $19"],
    });
  });

  it.each([["GB", "Upgrade £15"], ["DE", "Upgrade €17"], ["AU", "Upgrade A$29"]])("prices it in the currency of %s", async (country, button) => {
    expect((await planCard(await eventWith("free", 0), "", country)).buttons).toEqual([button]);
  });

  it("has nothing more to sell on a paid event", async () => {
    expect(await planCard(await eventWith("paid", 300))).toEqual({ heading: "Paid plan", count: "300 of 5,000 photos", marks: 3, notes: [PAID_NOTE, KEPT], buttons: [] });
  });

  it("says a free event is full, and how to go on", async () => {
    expect(await planCard(await eventWith("free", 199))).not.toHaveProperty("notes.2");
    expect(await planCard(await eventWith("free", 200))).toMatchObject({
      count: "200 of 200 photos",
      marks: 50,
      notes: ["This event is full, so nobody can add more photos.", "Upgrade for room for 5,000, or open your event and delete photos you don’t need.", KEPT],
      buttons: ["Upgrade $19"],
    });
  });

  it("says a paid event is full, with nothing to buy", async () => {
    expect(await planCard(await eventWith("paid", 5_000))).toMatchObject({
      count: "5,000 of 5,000 photos",
      notes: ["This event is full, so nobody can add more photos.", "To make room, open your event and delete photos you don’t need.", KEPT],
      buttons: [],
    });
  });

  it("says a refunded event keeps the photos it holds over the free limit", async () => {
    const id = await eventWith("free", 230);
    const over = "This event holds 230 photos, and a free event has room for 200. They all stay until the event expires. To add more, upgrade or delete photos.";
    expect(await planCard(id)).toMatchObject({ count: "230 of 200 photos", marks: 50, notes: [over, KEPT], buttons: ["Upgrade $19"] });
    expect((await planCard(id, "?refunded")).notes).toEqual(["Your refund is on its way. Stripe gives the money back to the card you paid with, which usually takes 5 to 10 days.", over, KEPT]);
  });

  it("is missing on an event from before pricing, which has no plan to show", async () => {
    const page = await pageText(`/host/events/${await eventWith("before_pricing", 30)}`, cookie);
    expect(page).toContain("Share with guests");
    expect(page).not.toContain('class="sharecard upgrade-card"');
  });

  it("calls the event free until Stripe confirms the payment, then thanks the photographer and offers the refund", async () => {
    quiet();
    const id = await eventWith("free", 0);
    expect(await planCard(id, "?checkout=done")).toMatchObject({ heading: "Free plan", notes: ["Thanks. Stripe is confirming your payment, and your event upgrades as soon as it does.", KEPT] });
    await sendWebhook(checkoutDone(eventSession("plan_card", id)));
    expect(await planCard(id, "?checkout=done")).toMatchObject({
      heading: "Paid plan",
      notes: ["Thanks, your payment went through. This event now has room for 5,000 photos, and an upload waiting in another tab carries on by itself.", KEPT, "Changed your mind? You can get a full refund for 14 more days."],
      buttons: ["Refund this event"],
    });
  });

  it("offers a prepaid event before a new payment", async () => {
    quiet();
    await sendWebhook(checkoutDone(packSession("plan_card_pack", HOST)));
    const id = await eventWith("free", 0);
    expect((await planCard(id)).notes).toContain("You have 5 prepaid events left.");
    const page = await pageText(`/host/events/${id}`, cookie);
    expect(page.indexOf("Use 1 of your 5 prepaid events")).toBeLessThan(page.indexOf(">Pay $19<"));
    await env.DB.prepare("DELETE FROM pack_credits WHERE buyer_email = ?").bind(HOST).run();
  });

  it("shows a company's event like any other, and sells its theme with the upgrade", async () => {
    const siteId = (await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', 1) RETURNING id").first<number>("id"))!;
    await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 1)").bind(siteId, HOST).run();
    expect(await planCard(await eventWith("paid", 40, { site_id: siteId }))).toMatchObject({ heading: "Paid plan", count: "40 of 5,000 photos" });
    expect(await pageText(`/host/events/${await eventWith("free", 0, { site_id: siteId })}`, cookie)).toContain("Your company’s theme on every page guests see");
  });
});
