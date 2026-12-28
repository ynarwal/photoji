import { EVENT_PRICES, type Currency } from "./prices";

export const PACK_COUNTS = [3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30, 50] as const;
export const PACK_DISCOUNTS = [
  { from: 3, percent: 30 },
  { from: 5, percent: 43 },
  { from: 10, percent: 45 },
  { from: 20, percent: 50 },
] as const;

export const PACK_RANGE = { fewest: PACK_COUNTS[0], most: PACK_COUNTS[11], leastOff: PACK_DISCOUNTS[0].percent, mostOff: PACK_DISCOUNTS[3].percent };

export type PackCount = (typeof PACK_COUNTS)[number];

export const START_COUNT: PackCount = 5;

// Reads the buyer's form and, after payment, the Checkout metadata the form produced.
export function parsePackCount(value: unknown): PackCount | null {
  return PACK_COUNTS.find((count) => String(count) === value) ?? null;
}

export function percentOff(events: PackCount): number {
  return Math.max(...PACK_DISCOUNTS.filter(({ from }) => events >= from).map(({ percent }) => percent));
}

export type PackCost = { each: number; total: number; saved: number };

export function packCost(events: PackCount, currency: Currency): PackCost {
  const single = EVENT_PRICES[currency];
  const each = Math.floor((single * (100 - percentOff(events))) / 100);
  return { each, total: each * events, saved: (single - each) * events };
}
