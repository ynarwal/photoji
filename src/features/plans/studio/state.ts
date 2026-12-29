import { DAY_MS } from "../../../core/event";

export const GRACE_DAYS = 14;
const GRACE_MS = GRACE_DAYS * DAY_MS;
export const HOUR_MS = 60 * 60 * 1000;
const EMAIL_TRIES_MS = DAY_MS;

export type WhyEnded = "cancelled" | "unpaid" | "refunded";
type Named = { subscriptionId: string; customerId: string };
type Subscribed = Named & { paidUntil: number; worksUntil: number };
export type RunningPlan = Subscribed & { state: "active" | "ending" | "late" };
export type EndedPlan = Subscribed & { state: "stopping" | "ended"; whyEnded: WhyEnded };
type StudioRow = { id: number; email: string; version: number };
export type RunningStudio = StudioRow & RunningPlan;
export type EndedStudio = StudioRow & EndedPlan;
export type Studio = (StudioRow & { state: "none" }) | RunningStudio | EndedStudio;

export type MonthlyPayment = { paymentIntent: string; isFirst: boolean; paidAt: number };
export type SubscriptionNow = Named &
  (
    | { kind: "not-started" }
    | { kind: "paid"; paidUntil: number; stopsAt: number | null; payment: MonthlyPayment | null }
    | { kind: "unpaid"; hasFailed: boolean; stopsAt: number | null }
    | { kind: "over"; endedAt: number; isForNonPayment: boolean }
  );

export type Change = { kind: "save"; next: RunningPlan | EndedPlan; checkAt: number | null; emailUntil: number | null | "keep" };
export type Decision = Change | { kind: "ignore" } | { kind: "not-paid-yet" } | { kind: "give-back" } | { kind: "wait" };

export function isRunning(studio: Studio): studio is RunningStudio {
  return studio.state === "active" || studio.state === "ending" || studio.state === "late";
}

export function decide(studio: Studio, stripe: SubscriptionNow, isTakenBack: boolean, now: number): Decision {
  const isCurrent = studio.state !== "none" && studio.subscriptionId === stripe.subscriptionId;
  if (isCurrent) return changeFrom(studio, nextPlan(studio, stripe, isTakenBack, now), now);
  if (stripe.kind === "over") return { kind: "ignore" };
  if (stripe.kind !== "paid") return { kind: "not-paid-yet" };
  if (studio.state === "stopping") return { kind: "wait" };
  if (isRunning(studio)) return { kind: "give-back" };
  return changeFrom(studio, isTakenBack ? over(stripe, stripe.paidUntil, "refunded", now, false) : paidPlan(stripe, now), now);
}

export function endOverdue(studio: Studio, isTakenBack: boolean, now: number): Change | null {
  if (!isRunning(studio) || studio.worksUntil > now) return null;
  const whyEnded = isTakenBack ? "refunded" : studio.state === "ending" ? "cancelled" : "unpaid";
  return changeOf(studio, over(studio, studio.paidUntil, whyEnded, studio.worksUntil, false), now);
}

export function closeMissing(studio: Studio, subscriptionId: string, now: number): Change | null {
  if (studio.state !== "stopping" || studio.subscriptionId !== subscriptionId) return null;
  return changeOf(studio, over(studio, studio.paidUntil, studio.whyEnded, studio.worksUntil, true), now);
}

function nextPlan(studio: Exclude<Studio, { state: "none" }>, stripe: SubscriptionNow, isTakenBack: boolean, now: number): RunningPlan | EndedPlan {
  const isClosed = stripe.kind === "over";
  const stop = (whyEnded: WhyEnded, at: number) => over(studio, studio.paidUntil, whyEnded, Math.min(studio.worksUntil, at), isClosed);
  if (isTakenBack) return stop("refunded", now);
  if (stripe.kind === "paid") return paidPlan(stripe, now);
  if (!isRunning(studio)) return stop(studio.whyEnded, studio.worksUntil);
  const graceEnds = studio.paidUntil + GRACE_MS;
  const lateUntil = (stopsAt: number): RunningPlan => ({ ...named(studio), state: "late", paidUntil: studio.paidUntil, worksUntil: Math.min(graceEnds, stopsAt) });
  if (stripe.kind === "over") {
    if (stripe.isForNonPayment && graceEnds > now) return lateUntil(graceEnds);
    const wasUnpaid = stripe.isForNonPayment || studio.state === "late";
    return stop(wasUnpaid ? "unpaid" : "cancelled", stripe.endedAt);
  }
  const stopsAt = stripe.kind === "unpaid" ? (stripe.stopsAt ?? graceEnds) : graceEnds;
  const unpaid = lateUntil(stopsAt);
  if (unpaid.worksUntil <= now) return stop("unpaid", unpaid.worksUntil);
  const hasFailed = studio.state === "late" || (stripe.kind === "unpaid" && stripe.hasFailed);
  return hasFailed ? unpaid : { ...unpaid, state: "active" };
}

function paidPlan(stripe: Extract<SubscriptionNow, { kind: "paid" }>, now: number): RunningPlan | EndedPlan {
  const { paidUntil, stopsAt } = stripe;
  const isEnding = stopsAt !== null && stopsAt <= paidUntil;
  const worksUntil = isEnding ? stopsAt : paidUntil + GRACE_MS;
  if (worksUntil <= now) return over(stripe, paidUntil, isEnding ? "cancelled" : "unpaid", worksUntil, false);
  return { ...named(stripe), state: isEnding ? "ending" : "active", paidUntil, worksUntil };
}

function over(from: Named, paidUntil: number, whyEnded: WhyEnded, worksUntil: number, isClosed: boolean): EndedPlan {
  return { ...named(from), state: isClosed ? "ended" : "stopping", whyEnded, paidUntil, worksUntil };
}

function named({ subscriptionId, customerId }: Named): Named {
  return { subscriptionId, customerId };
}

function changeFrom(studio: Studio, next: RunningPlan | EndedPlan, now: number): Decision {
  const isSettled = studio.state === "ended" && next.state === "ended" && studio.whyEnded === next.whyEnded;
  return isSettled ? { kind: "ignore" } : changeOf(studio, next, now);
}

function changeOf(studio: Studio, next: RunningPlan | EndedPlan, now: number): Change {
  return { kind: "save", next, checkAt: checkAt(next, now), emailUntil: emailUntil(studio, next, now) };
}

function checkAt(next: RunningPlan | EndedPlan, now: number): number | null {
  if (next.state === "ended") return null;
  if (next.state === "stopping") return now + HOUR_MS;
  if (next.state === "late") return Math.min(now + DAY_MS, next.worksUntil);
  const isRenewing = next.paidUntil <= now;
  return isRenewing ? Math.min(now + HOUR_MS, next.worksUntil) : next.paidUntil;
}

function newsOf(studio: Studio | RunningPlan | EndedPlan): string {
  if (studio.state === "none") return "none";
  if (studio.state === "late") return "late";
  return "whyEnded" in studio ? studio.whyEnded : "running";
}

function emailUntil(studio: Studio, next: RunningPlan | EndedPlan, now: number): Change["emailUntil"] {
  const [before, after] = [newsOf(studio), newsOf(next)];
  if (before === after) return "keep";
  const hasRecovered = before === "late" && after === "running";
  const neverRan = before === "none" && after !== "running";
  return hasRecovered || neverRan ? null : now + EMAIL_TRIES_MS;
}
