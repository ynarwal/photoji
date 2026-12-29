import { describe, expect, it } from "vitest";
import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../src/core/kept-days";
import { STUDIO_GB } from "../src/core/studio-room";
import { PACK_COUNTS, PACK_DISCOUNTS, packCost } from "../src/features/plans/packs";
import { FREE_PHOTOS, PAID_PHOTOS } from "../src/features/plans/plan";
import { CURRENCIES, currencyFor, EVENT_PRICES, eventPrice, parseCurrency, price, REFUND_DAYS, REFUND_NOTICE_DAYS, studioPrice } from "../src/features/plans/prices";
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
  });

  it("writes cents only when there are some", () => {
    expect([price(1900, "usd"), price(1083, "usd"), price(5415, "usd"), price(1050, "gbp"), price(47500, "aud")]).toEqual(["$19", "$10.83", "$54.15", "£10.50", "A$475"]);
  });
});

describe("PRODUCT.md", () => {
  it("has the prices, limits and days the code has", () => {
    const [usd, gbp, eur, aud] = CURRENCIES.map(eventPrice);
    expect(PRODUCT).toContain(`- Free: up to ${FREE_PHOTOS} photos, kept for ${FREE_KEPT_DAYS} days.`);
    expect(PRODUCT).toContain(`- Paid: ${usd}, ${gbp}, ${eur} or ${aud} for each event, up to ${PAID_PHOTOS.toLocaleString("en")} photos, kept for ${PAID_KEPT_DAYS} days.`);
    expect(PRODUCT).toContain(`A paid event is refunded in full within ${REFUND_DAYS} days`);
  });

  it("has the Studio plan's price, storage and days", () => {
    const [usd, gbp, eur, aud] = CURRENCIES.map(studioPrice);
    expect(PRODUCT).toContain(`the Studio plan instead: ${usd}, ${gbp}, ${eur} or ${aud} a month, with no yearly price.`);
    expect(PRODUCT).toContain(`room for ${PAID_PHOTOS.toLocaleString("en")} photos and ${PAID_KEPT_DAYS} days`);
    expect(PRODUCT).toContain(`The plan holds ${STUDIO_GB} GB, counting only the original photos`);
    expect(PRODUCT).toContain(`After a failed payment everything works for ${GRACE_DAYS} days`);
    expect(PRODUCT).toContain(`The first monthly payment is refunded in full within ${REFUND_DAYS} days, once for each photographer`);
    expect(PRODUCT).toContain(`It leaves at least ${REFUND_NOTICE_DAYS} days to download the photos, unless the event had less than that left while paid.`);
  });

  it("has the pack's counts and discounts", () => {
    const [first, second, third, fourth] = PACK_DISCOUNTS;
    expect(PRODUCT).toContain(`can buy a pack: ${PACK_COUNTS.slice(0, -1).join(", ")} or ${PACK_COUNTS.at(-1)} paid events, paid once.`);
    expect(PRODUCT).toContain(`${first.percent}% off from ${first.from} events, ${second.percent}% off from ${second.from}, ${third.percent}% off from ${third.from} and ${fourth.percent}% off from ${fourth.from}`);
  });
});

it("writes a pack's price with its pence, as Stripe charges it", () => {
  expect(CURRENCIES.map((currency) => price(packCost(5, currency).total, currency))).toEqual(["$54.15", "£42.75", "€48.45", "A$82.65"]);
});
