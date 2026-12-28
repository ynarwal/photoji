import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { KIND_PATHS } from "../src/features/demo";
import { eventPrice, type Currency } from "../src/features/plans/prices";

const ORIGIN = "https://example.com";
const PRICED_PAGES = ["/", ...Object.values(KIND_PATHS), "/pricing"];
const OTHER_PAGES = ["/organisers", "/demo", "/privacy", "/terms", "/login", "/feedback"];
const COUNTRIES: [Currency, string][] = [["usd", "US"], ["gbp", "GB"], ["eur", "IE"], ["aud", "AU"]];
const OLD_PRICES = {
  usd: ["$2.49", "$7.49", "$22.99", "$17.49", "$44.99", "$69.99"],
  gbp: ["£1.99", "£5.99", "£17.99", "£13.99", "£34.99", "£54.99"],
  eur: ["€2.29", "€6.49", "€19.99", "€14.99", "€38.99", "€59.99"],
  aud: ["A$3.99", "A$11.49", "A$34.99", "A$26.99", "A$69.99", "A$107.99"],
};
const OLD_WORDS = [/\b(10|25|50|100|250|500)(-| )guests?\b/i, /up to \d+ (guests|people)/i, /(over|past) \d+ guests/i, /\b(2,000|2,500|10,000|25,000|50,000) photos/i, /\b(10|20|25)% (off|to|less)/i, /(six|five|four) sizes/i, /guest (size|tier|limit)/i];

async function open(path: string, country: string): Promise<string> {
  const res = await exports.default.fetch(new Request(`${ORIGIN}${path}`, { cf: { country } as never }));
  expect(res.status, path).toBe(200);
  return res.text();
}

// What a visitor, a screen reader or a search engine reads: the text, the labels and the descriptions.
function wordsOf(page: string): string {
  const spoken = [...page.matchAll(/(?:aria-label|content|alt|placeholder|data-say-[a-z]+)="([^"]*)"/g)].map((match) => match[1]);
  const shown = page.replace(/<(style|script)\b.*?<\/\1>/gs, " ").replace(/<\/?b>/g, "").replace(/<[^>]+>/g, " ");
  return [shown, ...spoken].join(" ").replace(/\s+/g, " ");
}

it("covers every page in the sitemap", async () => {
  const sitemap = await (await exports.default.fetch(`${ORIGIN}/sitemap.xml`)).text();
  const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]!).pathname);
  expect(paths.length).toBeGreaterThan(0);
  expect(paths.filter((path) => ![...PRICED_PAGES, ...OTHER_PAGES].includes(path))).toEqual([]);
});

describe.each(COUNTRIES)("marketing pages in %s", (currency, country) => {
  it.each(PRICED_PAGES)("%s shows both plans, with the one price", async (path) => {
    const words = wordsOf(await open(path, country));
    expect(words).toContain("Free Up to 200 photos Kept for 30 days after the event.");
    expect(words).toContain(`${eventPrice(currency)} once Up to 5,000 photos Kept for 90 days after the event, with every feature.`);
  });

  it.each([...PRICED_PAGES, ...OTHER_PAGES])("%s has none of the old prices, sizes or discounts", async (path) => {
    const words = wordsOf(await open(path, country));
    expect(OLD_PRICES[currency].filter((label) => words.includes(label))).toEqual([]);
    expect(OLD_WORDS.map((pattern) => pattern.exec(words)?.[0]).filter(Boolean)).toEqual([]);
  });
});

it.each([["US", "$54.15"], ["GB", "£42.75"], ["IE", "€48.45"], ["AU", "A$82.65"]])("offers 5 events on /organisers in %s for %s", async (country, total) => {
  const page = await open("/organisers", country);
  expect(page).toContain(`<b>${total}</b>`);
  expect(wordsOf(page)).toContain("30% to 50%");
});
