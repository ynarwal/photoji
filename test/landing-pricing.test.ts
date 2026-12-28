import { afterEach, describe, expect, it, vi } from "vitest";
import { PACK_COUNTS, percentOff } from "../src/features/plans/packs";
import { landingPage } from "../src/pages/landing";
import { addEvent, pageText, signIn } from "./stripe-events";

afterEach(() => vi.restoreAllMocks());

const pricingOf = (page: string) => page.slice(page.indexOf('class="pricing"'), page.indexOf('class="faq"'));
const plansIn = (page: string) => /<ul class="price-plans">[\s\S]*?<\/ul>/.exec(page)?.[0];

describe("the landing page's price section", () => {
  it("states both plans, the refund and that guests never pay", async () => {
    const page = await pageText("/", "");
    const section = pricingOf(page);
    expect(section).toContain("Small events are free.\nBigger ones pay once.");
    expect(section).toContain("One price for each event, however many guests come. No subscription, and a full refund if you ask within 14 days.");
    expect([...section.matchAll(/<p class="plan-price">(.*?)<\/p><p class="plan-room">(.*?)<\/p>/g)].map(([, cost, room]) => [cost, room])).toEqual([["Free", "Up to 200 photos"], ["$19 <span>once</span>", "Up to 5,000 photos"]]);
    expect(section).toContain('<a class="price-all" href="/pricing">See what’s included</a>');
    expect(page).toContain('<p class="hero-price"><span>Free for up to 200 photos.</span>');
  });

  it("shows the same plans as the pricing page, in the visitor's currency", async () => {
    for (const [country, label] of [["US", "$19"], ["GB", "£15"], ["DE", "€17"], ["AU", "A$29"]] as const) {
      const [landing, pricing] = [await pageText("/", "", country), await pageText("/pricing", "", country)];
      expect(plansIn(landing)).toContain(label);
      expect(plansIn(pricing)).toBe(plansIn(landing));
      const email = `landing-price-${country}@example.com`;
      expect(await pageText(`/host/events/${(await addEvent(email)).id}`, await signIn(email), country)).toContain(`Pay ${label}`);
    }
  });

  it("leaves packs to the pricing page, at the discounts Checkout gives", async () => {
    const discounts = PACK_COUNTS.map(percentOff);
    const pricing = await pageText("/pricing", "");
    expect(pricing).toContain(`${Math.min(...discounts)}% to ${Math.max(...discounts)}% off <span>from ${Math.min(...PACK_COUNTS)} events</span></p><p>Pick how many events.`);
    expect(pricing).toContain('<a href="/login?next=/host/packs">See event packs</a>');
    expect(pricingOf(await pageText("/", ""))).not.toContain("/host/packs");
    expect(landingPage(true)).not.toContain("/host/packs");
  });
});
