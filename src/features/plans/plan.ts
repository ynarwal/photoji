import { isStudioOver, type Plan, type StudioColumns } from "../../core/event";
import type { WayUp } from "../../core/feature";
import type { OnSale } from "../../core/studio-sale";

export const FREE_PHOTOS = 200;
export const PAID_PHOTOS = 5_000;
export const FREE_EVENTS = 5;
const NEAR_LIMIT_SHARE = 0.8;
const MOST_TICKS = 50;

const PLANS: Record<Plan, "no plan" | "free" | "paid" | "studio"> = {
  before_pricing: "no plan",
  free: "free",
  paid: "paid",
  studio: "studio",
  guests_25: "paid",
  guests_50: "paid",
  guests_100: "paid",
  guests_250: "paid",
  guests_500: "paid",
};

function isPlan(value: unknown): value is Plan {
  return typeof value === "string" && Object.hasOwn(PLANS, value);
}

export function parsePlan(value: unknown): Plan | null {
  return isPlan(value) ? value : null;
}

// Null for events made before pricing, which have no limit.
export function photoLimit(plan: Plan): number | null {
  const kind = PLANS[plan];
  if (kind === "no plan") return null;
  return kind === "free" ? FREE_PHOTOS : PAID_PHOTOS;
}

export function nearPhotoLimit(limit: number): number {
  return limit * NEAR_LIMIT_SHARE;
}

export function canUpgrade(plan: Plan): boolean {
  return PLANS[plan] === "free";
}

// A free event, or one whose monthly plan has ended, can hold more once it is paid for.
export function canBuy(event: StudioColumns): boolean {
  return canUpgrade(event.plan) || isStudioOver(event);
}

export function wayUp(event: StudioColumns, onSale: OnSale, prepaidLeft: number): WayUp | null {
  if (!canBuy(event)) return null;
  if (onSale !== "nothing") return onSale;
  return prepaidLeft > 0 ? "prepaid" : null;
}

// Null for events made before pricing, which have no plan.
export function planName(plan: Plan): string | null {
  const kind = PLANS[plan];
  if (kind === "no plan") return null;
  if (kind === "studio") return "Monthly";
  return kind === "free" ? "Free" : "Paid";
}

export function prepaidLine(left: number): string | null {
  return left > 0 ? `${left} prepaid ${left === 1 ? "event" : "events"} left` : null;
}

export type CheckoutReturn = "confirming" | "upgraded" | "plan-started" | "prepaid" | "refunded";

// What to tell a host coming back from Checkout. Stripe usually confirms before sending them back.
// A delayed payment, such as a bank debit, can take days.
export function checkoutReturn(plan: Plan, params: URLSearchParams, isStudioRunning = false): CheckoutReturn | null {
  const isPaid = PLANS[plan] === "paid";
  if (params.has("refunded") && !isPaid) return "refunded";
  const returned = params.get("checkout");
  if (returned === "prepaid" && isPaid) return "prepaid";
  if (returned === "plan" && isStudioRunning) return "plan-started";
  const isBack = returned === "done" || returned === "plan";
  if (!isBack || isStudioRunning) return null;
  return isPaid ? "upgraded" : "confirming";
}

// The plan card's row of marks, true for a filled one. Big plans share 50 marks, so the row fits a phone.
// One photo always fills a mark, and the last mark fills only with the last photo.
export function photoTicks(photos: number, limit: number): boolean[] {
  const share = Math.floor((photos * MOST_TICKS) / limit);
  const filled = photos > 0 ? Math.max(1, share) : 0;
  return Array.from({ length: MOST_TICKS }, (_, index) => index < filled);
}

export function planComesFirst(plan: Plan, photos: number, checkout: CheckoutReturn | null): boolean {
  const limit = photoLimit(plan);
  const isNear = limit !== null && photos >= nearPhotoLimit(limit);
  return isNear || checkout !== null;
}
