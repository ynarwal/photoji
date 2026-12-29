import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CURRENCIES, studioPrice } from "../src/features/plans/prices";
import { landingPage } from "../src/pages/landing";
import { HOME_CSS } from "../src/pages/landing-styles";
import { ORGANISERS_CSS } from "../src/pages/organisers-styles";
import { pricingPage } from "../src/pages/pricing";
import { PRICING_CSS } from "../src/pages/pricing-styles";
import { checkoutDone, creditsOf, packSession, quiet, sendWebhook } from "./stripe-events";
import { clearStudios, FakeStripe, startStudio, visit } from "./studio-stripe";

let stripe: FakeStripe;

beforeEach(async () => {
  await clearStudios();
  stripe = new FakeStripe();
  quiet();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await clearStudios();
});

const read = async (path: string, flag: string | null = "on", email: string | null = null) => (await visit(path, email, { flag })).text();
const wordsOf = (page: string) => page.replace(/<(style|script)\b.*?<\/\1>/gs, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("while the plan is off", () => {
  it.each([null, "off", "true"])("no public page mentions it, and packs are sold: the flag is %s", async (flag) => {
    for (const path of ["/", "/pricing", "/terms", "/privacy"]) expect(wordsOf(await read(path, flag)), path).not.toMatch(/studio plan|a month|\b200 GB\b/i);
    expect(await read("/pricing", flag)).toContain("See event packs");
    expect(wordsOf(await read("/terms", flag))).toContain("There is no subscription, and guests never pay.");
    const sale = await visit("/host/packs", "buys-pack@example.com", { method: "POST", form: { events: "5", currency: "usd" }, flag });
    expect(sale.status).toBe(303);
  });

  it("keeps the plan's terms for a host who has it", async () => {
    const email = "keeps-terms@example.com";
    await startStudio(stripe, "keepsterms", email);
    for (const path of ["/terms", "/privacy"]) {
      expect(wordsOf(await read(path, null, email))).toContain("Studio plan");
      expect(wordsOf(await read(path, null, "other@example.com"))).not.toContain("Studio plan");
    }
    expect(wordsOf(await read("/terms", null, email))).not.toContain("no longer sold");
  });
});

describe("the pricing page while the plan is on sale", () => {
  it("shows three prices in the visitor's currency, on the home page too", () => {
    for (const currency of CURRENCIES) {
      for (const page of [pricingPage(false, undefined, currency, true), landingPage(false, undefined, currency, true)]) {
        const prices = [...page.matchAll(/<p class="plan-price">(.*?)<\/p>/g)].map(([, label]) => label);
        const amount = studioPrice(currency);
        expect(prices, currency).toEqual(["Free", `${amount}<small> for one event</small>`, `${amount}<small> a month</small>`]);
        expect(page).toContain('<a class="cta" href="/login?next=/host/studio">Start the Studio plan</a>');
        expect(page).not.toContain("No subscription");
      }
    }
    expect(pricingPage(true, undefined, "usd", true)).toContain('<a class="cta" href="/host/studio">Start the Studio plan</a>');
  });

  it("has a description of a length search engines show", () => {
    const description = /<meta name="description" content="([^"]*)">/.exec(pricingPage(false, undefined, "aud", true))![1]!;
    expect(description).toContain("A$29 a month for every event you shoot");
    expect(description.length).toBeGreaterThanOrEqual(120);
    expect(description.length).toBeLessThanOrEqual(180);
  });

  it("answers with the plan's exact terms, and sells no packs", async () => {
    const words = wordsOf(await read("/pricing"));
    for (const term of [
      "$19 a month for every event you shoot. Each one holds up to 5,000 photos, has every paid feature and is kept for 90 days after its last day.",
      "What fits in 200 GB? About 40,000 photos of 5 MB. We count the original photos in all your Studio events that haven’t expired. When it’s full, new uploads wait and nothing is deleted.",
      "The plan runs to the end of the month you’ve paid for. After that your events take no new photos. Each one is deleted 90 days after its last day, or 30 days after the plan ends if that is later, and any days you added by extending it are gone.",
      "Everything keeps working for 14 days while you update your card.",
      "Your first Studio payment comes back in full if you ask within 14 days, once.",
      "Later months aren’t refunded.",
    ]) expect(words).toContain(term);
    expect(words).not.toMatch(/\bpacks?\b/i);
    expect(words).not.toMatch(/unlimited|no limit/i);
  });
});

describe("the plan's layout", () => {
  const rulesAt = (css: string, width: number) => css.replace(/@media \(max-width: (\d+)px\) \{\n([^]*?)\n\}/g, (_, most, rules) => (width <= Number(most) ? rules : ""));
  const lastRule = (css: string, selector: string) => css.split("\n").filter((line) => line.trim().startsWith(`${selector} {`)).at(-1) ?? "";

  it.each([[HOME_CSS, ".price.three-plans"], [PRICING_CSS, ".price-plans.three-plans"]])("puts three plans side by side only where the longest button fits", (css, selector) => {
    expect(lastRule(rulesAt(css, 861), selector)).toContain("grid-template-columns: repeat(3, minmax(0, 1fr))");
    expect(lastRule(rulesAt(css, 860), selector)).toContain("grid-template-columns: minmax(0, 1fr)");
  });

  it("starts the organisers section's words level with its title, at a width that reads well", () => {
    expect(ORGANISERS_CSS).toContain(".organisers :is(.permission, .by-month, .start) { align-items: start; }");
    expect(lastRule(ORGANISERS_CSS, ".by-month p")).toContain("max-width: 36rem");
  });
});

describe("the terms and privacy pages while the plan is on sale", () => {
  it("say the same terms, and that packs already bought keep working", async () => {
    const words = wordsOf(await read("/terms"));
    for (const term of [
      "up to 5,000 photos in each and every paid feature",
      "All the events on your plan together have room for 200 GB of original photos. When that is full, new uploads wait until there is room. We never delete anything to make room.",
      "An event on the plan is kept for 90 days after its last day, and you can extend it by 30 days as often as you like while the plan runs.",
      "You can cancel at any time, and the plan then runs to the end of the month you have paid for. If a payment fails, everything keeps working for 14 days, and then the plan ends.",
      "Your first Studio payment can be refunded in full, once, within 14 days of paying",
      "with at least 7 days left to download its photos if it had that long. If photos were added after you paid, it is deleted no later than 30 days after its last day, or 30 days after the refund if that is later.",
      "Packs of events are no longer sold. The ones already bought work as before and never expire.",
      "A pack of events can be refunded in full within 14 days of paying, as long as none of its events have been",
    ]) expect(words).toContain(term);
    expect(words).not.toContain("no subscription");
    expect(wordsOf(await read("/privacy"))).toContain("For a host with the Studio plan: their email address, Stripe’s references for them and the plan");
  });
});

describe("packs once the plan is on sale", () => {
  const buy = (email: string) => visit("/host/packs", email, { method: "POST", form: { events: "5", currency: "usd" } });

  it("aren't sold, even from a page opened before", async () => {
    const answer = await buy("late@example.com");
    expect([answer.status, await answer.text()]).toEqual([403, "Event packs are no longer sold. The Studio plan covers every event you make for one price a month."]);
    expect(stripe.callsTo("POST", "/v1/checkout/sessions")).toEqual([]);
    expect((await visit("/host/packs", "late@example.com")).headers.get("location")).toBe("/host/studio");
  });

  it("still arrive when paid for from a page opened before, show what is left, and can be refunded", async () => {
    const email = "holder@example.com";
    await sendWebhook(checkoutDone(packSession("holder", email)));
    const page = await read("/host/packs", "on", email);
    expect(wordsOf(page)).toContain("5 of 5 prepaid events left");
    expect(page).toContain("We no longer sell event packs");
    expect(page).not.toContain('action="/host/packs"');
    const refund = await visit("/host/packs/refund", email, { method: "POST", form: { pack: "cs_holder" } });
    expect(refund.headers.get("location")).toBe("/host/packs?refunded");
    expect(await creditsOf(email)).toEqual([]);
    expect(wordsOf(await read("/host/packs?refunded", "on", email))).toContain("Your refund is on its way");
  });

  it("can still be spent on a new event and on a free one", async () => {
    const email = "spender@example.com";
    await sendWebhook(checkoutDone(packSession("spender", email)));
    const form = { name: "Party", date: new Date().toISOString().slice(0, 10), mode: "everyone", pay: "prepaid" };
    const made = await visit("/host", email, { method: "POST", form });
    const id = Number(/\/host\/events\/(\d+)/.exec(made.headers.get("location")!)![1]);
    expect(await env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(id).first("plan")).toBe("paid");
    expect((await creditsOf(email)).filter(({ event_id }) => event_id === id)).toHaveLength(1);
  });
});
