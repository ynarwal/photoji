import { describe, expect, it } from "vitest";
import { EXTENSION_DAYS, FREE_KEPT_DAYS, KEPT_AFTER_PLAN, PAID_KEPT_DAYS } from "../src/core/kept-days";
import { STUDIO_GB } from "../src/core/studio-room";
import { PACK_COUNTS, PACK_DISCOUNTS, packCost } from "../src/features/plans/packs";
import { FREE_EVENTS, FREE_PHOTOS, PAID_PHOTOS } from "../src/features/plans/plan";
import { CURRENCIES, currencyFor, EVENT_PRICES, eventPrice, parseCurrency, price, REFUND_DAYS, REFUND_NOTICE_DAYS, STUDIO_PRICES, studioMonth, studioPrice } from "../src/features/plans/prices";
import { GRACE_DAYS } from "../src/features/plans/studio/state";

const PRODUCT = Object.values(import.meta.glob<string>("../PRODUCT.md", { query: "?raw", import: "default", eager: true }))[0]!;

describe("currencyFor", () => {
  it("gives pounds in the UK, Australian dollars in Australia and euros where the euro is used", () => {
    expect(currencyFor("GB")).toBe("gbp");
    expect(currencyFor("AU")).toBe("aud");
    expect(currencyFor("DE")).toBe("eur");
    expect(currencyFor("BG")).toBe("eur");
    expect(currencyFor("XK")).toBe("eur");
  });

  it("gives US dollars everywhere else, and when the country is unknown", () => {
    for (const country of ["US", "CA", "CH", undefined, ""]) expect(currencyFor(country)).toBe("usd");
  });

  it("reads only the currencies we sell in", () => {
    for (const currency of CURRENCIES) expect(parseCurrency(currency)).toBe(currency);
    for (const other of ["chf", "USD", "", null, undefined]) expect(parseCurrency(other)).toBeNull();
  });
});

describe("prices", () => {
  it("is one price in each currency", () => {
    expect(EVENT_PRICES).toEqual({ usd: 1900, gbp: 1500, eur: 1700, aud: 2900 });
    expect(CURRENCIES.map(eventPrice)).toEqual(["$19", "£15", "€17", "A$29"]);
    expect(STUDIO_PRICES).toEqual({ usd: 900, gbp: 700, eur: 800, aud: 1400 });
    expect(CURRENCIES.map(studioMonth)).toEqual(["$9 a month", "£7 a month", "€8 a month", "A$14 a month"]);
  });

  it("writes cents only when there are some", () => {
    expect([price(1900, "usd"), price(1083, "usd"), price(5415, "usd"), price(1050, "gbp"), price(47500, "aud")]).toEqual(["$19", "$10.83", "$54.15", "£10.50", "A$475"]);
  });
});

describe("PRODUCT.md", () => {
  const photos = PAID_PHOTOS.toLocaleString("en");

  it("has the free event's limits and days the code has", () => {
    expect(PRODUCT).toContain(`- Free: up to ${FREE_PHOTOS} photos, kept for ${FREE_KEPT_DAYS} days. A photographer can have ${FREE_EVENTS} free events at a time.`);
  });

  it("has the plan's price, storage and days", () => {
    const [usd, gbp, eur, aud] = CURRENCIES.map(studioPrice);
    expect(PRODUCT).toContain(`- The plan: ${usd}, ${gbp}, ${eur} or ${aud} a month for every event they shoot, up to ${photos} photos in each, kept for ${PAID_KEPT_DAYS} days. It holds ${STUDIO_GB} GB, and there is no yearly price.`);
    expect(PRODUCT).toContain(`The plan holds ${STUDIO_GB} GB, counting only the original photos`);
    expect(PRODUCT).toContain(`After a failed payment everything works for ${GRACE_DAYS} days`);
    expect(PRODUCT).toContain(`The first monthly payment is refunded in full within ${REFUND_DAYS} days, once for each photographer`);
    expect(PRODUCT).toContain(`they can keep an event ${EXTENSION_DAYS} days longer as often as they like`);
  });

  it("has the days an event is kept after the plan ended, as we word them everywhere", () => {
    expect(PRODUCT).toContain(`Each one is deleted ${KEPT_AFTER_PLAN.replace("the plan ends", "the plan ended")}.`);
    expect(PRODUCT).toContain(`never later than the date it already had or ${PAID_KEPT_DAYS} days after the refund.`);
  });

  it("has the price of one event until the plan is on sale", () => {
    const [usd, gbp, eur, aud] = CURRENCIES.map(eventPrice);
    expect(PRODUCT).toContain(`Until the plan is on sale, one event costs ${usd}, ${gbp}, ${eur} or ${aud}, and packs of events are sold at a discount.`);
    expect(PACK_DISCOUNTS.map(({ from, percent }) => [from, percent])).toEqual([[3, 30], [5, 43], [10, 45], [20, 50]]);
    expect(REFUND_NOTICE_DAYS).toBe(7);
    expect(PACK_COUNTS).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30, 50]);
  });
});

it("writes a pack's price with its pence, as Stripe charges it", () => {
  expect(CURRENCIES.map((currency) => price(packCost(5, currency).total, currency))).toEqual(["$54.15", "£42.75", "€48.45", "A$82.65"]);
});
