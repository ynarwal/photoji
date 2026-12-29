import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../src/core/kept-days";
import { PACK_COUNTS, percentOff } from "../src/features/plans/packs";
import { CURRENCIES, eventPrice } from "../src/features/plans/prices";
import { pricingPage } from "../src/pages/pricing";
import { PRICING_EVERY_EVENT, PRICING_NOTES, PRICING_PAID_EVENTS, pricingQuestions } from "../src/pages/pricing-copy";

const ORIGIN = "https://example.com";

function visit(path: string, country: string | null = null): Promise<Response> {
  const cf: CfProperties = country ? { country } : {};
  return exports.default.fetch(new Request(`${ORIGIN}${path}`, { redirect: "manual", cf }));
}

function tag(page: string, pattern: RegExp): string {
  return pattern.exec(page)?.[1] ?? "";
}

describe("the pricing page", () => {
  it("has its own title, description, canonical and heading", async () => {
    const response = await visit("/pricing");
    const page = await response.text();
    expect(response.status).toBe(200);
    expect(tag(page, /<title>([^<]*)<\/title>/)).toBe("Pricing: Photoji");
    const description = tag(page, /<meta name="description" content="([^"]*)">/);
    expect(description.length).toBeGreaterThanOrEqual(120);
    expect(description.length).toBeLessThanOrEqual(180);
    expect(description).toContain("Events of up to 200 photos are free.");
    expect(description).toContain("For up to 5,000, pay $19 once for the event, however many guests come.");
    expect(page).toContain(`<link rel="canonical" href="${ORIGIN}/pricing">`);
    expect(tag(page, /<meta property="og:title" content="([^"]*)">/)).toBe("Pricing: Photoji");
    expect(tag(page, /<meta property="og:description" content="([^"]*)">/)).toBe(description);
    expect(page).toContain('<h1 id="pricing-title">One event.\nOne price.</h1>');
  });

  it("lists what every event gets and what paid events also get", async () => {
    const page = await (await visit("/pricing")).text();
    const everyEvent = PRICING_EVERY_EVENT.features.map((feature) => `<li>${feature}</li>`).join("");
    const paidEvents = PRICING_PAID_EVENTS.features.map(({ name, text }) => `<li><b>${name}</b> <span>${text}</span></li>`).join("");
    expect(page).toContain(`<h3>Every event, free or paid</h3><ul>${everyEvent}</ul>`);
    expect(page).toContain(`<h3>Paid events also get</h3><ul>${paidEvents}</ul>`);
    expect(PRICING_EVERY_EVENT.features).toEqual(["Uploads, likes and comments", "Albums", "Finding the photos you’re in with a selfie, which stays on your phone", "A button to book the photographer", "Every photo in full size, or all of them in one zip", "Kept for at least 30 days"]);
    expect(PRICING_PAID_EVENTS.features.map(({ name }) => name)).toEqual(["Slideshow", "You see it first", "Private", "Surprise reveal", "Kept for 90 days"]);
    expect(paidEvents).toContain("Three times as long as a free event.");
    expect(PAID_KEPT_DAYS / FREE_KEPT_DAYS).toBe(3);
    for (const { question, answer } of PRICING_NOTES) expect(page).toContain(`<div><h3>${question}</h3><p>${answer}</p></div>`);
  });

  it("offers packs at the discounts Checkout gives, and lets a signed-out visitor sign in on the page", async () => {
    const page = await (await visit("/pricing")).text();
    expect(page).toContain('<a class="more" href="/login?next=/host/packs">See event packs</a>');
    const discounts = PACK_COUNTS.map(percentOff);
    expect(page).toContain(`<p><b>${Math.min(...discounts)}% to ${Math.max(...discounts)}% off</b> from ${Math.min(...PACK_COUNTS)} events. Pick how many events. The more you buy, the less each one costs. Pay once, and they never expire.</p>`);
    expect(page).toContain('<dialog id="signin-sheet"');
    expect(pricingPage(true)).toContain('<a class="more" href="/host/packs">See event packs</a>');
    expect(pricingPage(true)).not.toContain('<dialog id="signin-sheet"');
  });

  it("starts an event from both prices and from the end of the page, after signing in if needed", () => {
    const starts = (page: string) => [...page.matchAll(/<a class="cta[^"]*" href="([^"]+)">(?:Create an event|Start free)<\/a>/g)].map(([, href]) => href);
    expect(starts(pricingPage(false))).toEqual(["/login?next=/host/new", "/login?next=/host/new", "/login?next=/host/new"]);
    expect(starts(pricingPage(true))).toEqual(["/host/new", "/host/new", "/host/new"]);
  });

  it("shows the price in every currency", async () => {
    expect(await (await visit("/pricing", "GB")).text()).toContain("pay £15 once for the event");
    for (const currency of CURRENCIES) {
      const priced = pricingPage(false, ORIGIN, currency);
      expect([...priced.matchAll(/<p class="plan-price">(.*?)<\/p>/g)].map(([, label]) => label), currency).toEqual(["Free", eventPrice(currency)]);
    }
  });

  it("answers the questions people ask about paying", async () => {
    const page = await (await visit("/pricing")).text();
    const questions = pricingQuestions("usd");
    expect(questions.map(({ question }) => question)).toEqual(["Is it really free?", "Can I get a refund?", "How long are photos kept?", "Is there a limit on uploads?"]);
    for (const { question, answer } of questions) expect(page).toContain(`<div><h3>${question}</h3><p>${answer}</p></div>`);
    expect(page).toContain("A bigger event costs $19 once, for up to 5,000 photos");
    expect(page).toContain("each up to 25 MB");
  });
});
