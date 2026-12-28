import { describe, expect, it } from "vitest";
import { PACK_COUNTS, PACK_DISCOUNTS, packCost, parsePackCount, percentOff } from "../src/features/plans/packs";
import { CURRENCIES, EVENT_PRICES } from "../src/features/plans/prices";

describe("what a pack costs", () => {
  it("sells the agreed counts, at the agreed discounts", () => {
    expect(PACK_COUNTS).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30, 50]);
    expect(PACK_COUNTS.map(percentOff)).toEqual([30, 30, 43, 43, 43, 43, 43, 45, 45, 50, 50, 50]);
    expect(PACK_DISCOUNTS.every(({ from }) => PACK_COUNTS.includes(from))).toBe(true);
  });

  it("charges 5 events in each currency", () => {
    expect(CURRENCIES.map((currency) => [currency, packCost(5, currency).total])).toEqual([["usd", 5415], ["gbp", 4275], ["eur", 4845], ["aud", 8265]]);
  });

  it("charges 10 and 50 events", () => {
    expect(packCost(10, "usd")).toEqual({ each: 1045, total: 10450, saved: 8550 });
    expect(packCost(50, "usd")).toEqual({ each: 950, total: 47500, saved: 47500 });
  });

  it("rounds each event down to the cent, then multiplies, and always saves money", () => {
    for (const events of PACK_COUNTS) {
      for (const currency of CURRENCIES) {
        const single = EVENT_PRICES[currency];
        const { each, total, saved } = packCost(events, currency);
        const name = `${events} in ${currency}`;
        const exact = (single * (100 - percentOff(events))) / 100;
        expect(Number.isInteger(each), name).toBe(true);
        expect(exact - each, name).toBeGreaterThanOrEqual(0);
        expect(exact - each, name).toBeLessThan(1);
        expect(total, name).toBe(each * events);
        expect(total + saved, name).toBe(single * events);
        expect(saved, name).toBeGreaterThan(0);
      }
    }
  });

  it("costs more for more events, and never more for each", () => {
    for (const currency of CURRENCIES) {
      const costs = PACK_COUNTS.map((events) => packCost(events, currency));
      costs.slice(1).forEach((cost, i) => {
        expect(cost.total, `${PACK_COUNTS[i + 1]} in ${currency}`).toBeGreaterThan(costs[i]!.total);
        expect(cost.each, `${PACK_COUNTS[i + 1]} in ${currency}`).toBeLessThanOrEqual(costs[i]!.each);
      });
    }
  });
});

describe("reading how many events a pack has", () => {
  it("reads every count on sale", () => {
    for (const events of PACK_COUNTS) expect(parsePackCount(String(events))).toBe(events);
  });

  it.each([null, undefined, "", "0", "1", "2", "11", "49", "51", "100", "-5", "5.0", " 5", "05", "5e0", "five", 5])("refuses %j", (events) => {
    expect(parsePackCount(events)).toBeNull();
  });
});
