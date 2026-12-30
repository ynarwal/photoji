import { DAY_MS } from "../../../core/event";
import type { Currency } from "../prices";
import { closesAt, refundPayment } from "../stripe";
import { tellStudio } from "./emails";
import { tellAboutStorage } from "./storage/emails";
import { runningStudioUsage } from "./storage/queries";
import { claimCheckout, dropCheckout, dueCheckouts, dueStudios, findCheckoutOf, findPaymentHistory, findStudio, findStudioWith, keepCheckoutPage, lookAtCheckoutAgain, lookAtStudioAgain, saveStudio, settleAll, studioIdFor, takeBackPayment, untoldStudios, type DueStudio, type StudioCheckout } from "./queries";
import { closeMissing, decide, endOverdue, GRACE_DAYS, HOUR_MS, isRunning, type Studio, type SubscriptionNow } from "./state";
import { cancelSubscription, isPaymentRefunded, openStudioCheckout, readCheckout, readSubscription, type StudioMessage } from "./stripe";

const FIVE_MINUTES_MS = 5 * 60 * 1000;
const MOST_TRIES = 5;

export type SyncOutcome = "saved" | "nothing-to-do" | "not-paid-yet" | "try-again";

type PaymentSeen = { isTakenBack: boolean; isRefunded: boolean; isNew: boolean };

async function lookAtPayment(env: Env, stripe: SubscriptionNow): Promise<PaymentSeen | "failed"> {
  const paymentIntent = stripe.kind === "paid" ? (stripe.payment?.paymentIntent ?? null) : null;
  const { isKnown, isTakenBack } = await findPaymentHistory(env, stripe.subscriptionId, paymentIntent);
  const isNew = paymentIntent !== null && !isKnown;
  const isRefunded = isNew ? await isPaymentRefunded(env, paymentIntent) : false;
  return isRefunded === "failed" ? "failed" : { isTakenBack: isTakenBack || isRefunded, isRefunded, isNew };
}

async function giveBack(env: Env, stripe: SubscriptionNow): Promise<SyncOutcome> {
  const paymentIntent = stripe.kind === "paid" ? stripe.payment?.paymentIntent : undefined;
  const isRefunded = paymentIntent === undefined || (await refundPayment(env, paymentIntent));
  const isGivenBack = isRefunded && (await cancelSubscription(env, stripe.subscriptionId));
  if (!isGivenBack) return "try-again";
  console.log(`studio subscription ${stripe.subscriptionId} was a second one for the same host, so it was refunded and cancelled`);
  return "nothing-to-do";
}

async function closeUnknown(env: Env, studio: Studio, subscriptionId: string): Promise<SyncOutcome> {
  console.error(`Stripe knows no subscription ${subscriptionId}, which studio ${studio.id} is ${studio.state} with`);
  const now = Date.now();
  const closed = closeMissing(studio, subscriptionId, now);
  const isSaved = closed !== null && (await saveStudio(env, studio, closed, null, now));
  return isSaved ? "saved" : "try-again";
}

export async function syncStudio(env: Env, studioId: number, subscriptionId: string): Promise<SyncOutcome> {
  for (let tries = 0; tries < MOST_TRIES; tries++) {
    const studio = await findStudio(env, studioId);
    if (!studio) return "nothing-to-do";
    const stripe = await readSubscription(env, subscriptionId);
    if (stripe === "failed") return "try-again";
    if (stripe === "missing") return closeUnknown(env, studio, subscriptionId);
    const payment = await lookAtPayment(env, stripe);
    if (payment === "failed") return "try-again";
    const now = Date.now();
    const decision = decide(studio, stripe, payment.isTakenBack, now);
    if (decision.kind === "ignore") return "nothing-to-do";
    if (decision.kind === "not-paid-yet") return "not-paid-yet";
    if (decision.kind === "wait") return "try-again";
    if (decision.kind === "give-back") return giveBack(env, stripe);
    const newPayment = stripe.kind === "paid" && stripe.payment !== null && payment.isNew ? { ...stripe.payment, isRefunded: payment.isRefunded } : null;
    const isSaved = await saveStudio(env, studio, decision, newPayment, now);
    if (!isSaved) continue;
    if (decision.next.state !== "stopping") return "saved";
    if (!(await cancelSubscription(env, subscriptionId))) return "try-again";
  }
  console.error(`studio ${studioId} kept changing while it was being read, so it will be read again`);
  return "try-again";
}

async function syncAndTell(env: Env, studioId: number, subscriptionId: string): Promise<SyncOutcome> {
  const outcome = await syncStudio(env, studioId, subscriptionId);
  await tellStudio(env, studioId, Date.now());
  return outcome;
}

export async function applyStudioMessage(env: Env, { messageId, subscriptionId, buyer }: StudioMessage): Promise<SyncOutcome> {
  const known = subscriptionId === null ? null : await findStudioWith(env, subscriptionId);
  if (known === null && buyer.kind === "of-another-site") return "nothing-to-do";
  const studioId = known ?? (buyer.kind === "host" ? await studioIdFor(env, buyer.email) : null);
  if (subscriptionId === null || studioId === null) {
    console.error(`Stripe message ${messageId} is about studio subscription ${subscriptionId ?? "with no id"}, made here, but this version can't read whose it is, so Stripe will send it again`);
    return "try-again";
  }
  return syncAndTell(env, studioId, subscriptionId);
}

export async function applyStudioRefund(env: Env, paymentIntent: string, by: "refund" | "dispute"): Promise<SyncOutcome | "not-a-studio-payment"> {
  const payment = await takeBackPayment(env, paymentIntent, by, Date.now());
  if (!payment) return "not-a-studio-payment";
  return payment.endsPlan ? syncAndTell(env, payment.studioId, payment.subscriptionId) : "nothing-to-do";
}

export type CheckoutStart = { kind: "pay"; url: string } | { kind: "has-studio" } | { kind: "closing" } | { kind: "confirming" } | { kind: "failed" };
export type StudioBuyer = { email: string; currency: Currency; paidUrl: string; backUrl: string };

const FAILED = { kind: "failed" } as const;

async function openClaimed(env: Env, claim: string, closes: number, buyer: StudioBuyer): Promise<CheckoutStart> {
  const page = await openStudioCheckout(env, { ...buyer, closesAt: closes });
  if (!page) {
    await dropCheckout(env, claim);
    return FAILED;
  }
  return (await keepCheckoutPage(env, claim, page)) ? { kind: "pay", url: page.url } : FAILED;
}

const PAGE_WAITS = 20;
const PAGE_WAIT_MS = 250;

async function waitForPage(env: Env, studioId: number): Promise<StudioCheckout | null> {
  for (let waits = 0; waits < PAGE_WAITS; waits++) {
    const checkout = await findCheckoutOf(env, studioId);
    if (!checkout || checkout.page) return checkout;
    await scheduler.wait(PAGE_WAIT_MS);
  }
  return findCheckoutOf(env, studioId);
}

async function joinCheckout(env: Env, studioId: number): Promise<CheckoutStart | "claim-again"> {
  const checkout = await waitForPage(env, studioId);
  if (!checkout) return "claim-again";
  if (!checkout.page) return FAILED;
  const found = await readCheckout(env, checkout.page.sessionId);
  if (found === "failed") return FAILED;
  if (found.kind === "open") return { kind: "pay", url: checkout.page.url };
  await settleCheckout(env, checkout, Date.now());
  return "claim-again";
}

export async function startStudioCheckout(env: Env, buyer: StudioBuyer): Promise<CheckoutStart> {
  const studioId = await studioIdFor(env, buyer.email);
  for (let tries = 0; tries < 2; tries++) {
    const now = Date.now();
    const closes = closesAt(now);
    const claim = await claimCheckout(env, studioId, closes, now + FIVE_MINUTES_MS);
    if (claim !== null) return openClaimed(env, claim, closes, buyer);
    const studio = await findStudio(env, studioId);
    if (studio && isRunning(studio)) return { kind: "has-studio" };
    if (studio?.state === "stopping") return { kind: "closing" };
    const joined = await joinCheckout(env, studioId);
    if (joined !== "claim-again") return joined;
  }
  const studio = await findStudio(env, studioId);
  return studio && isRunning(studio) ? { kind: "has-studio" } : { kind: "confirming" };
}

async function settleCheckout(env: Env, { studioId, claim, closesAt: closedAt, page }: StudioCheckout, now: number): Promise<void> {
  const found = page ? await readCheckout(env, page.sessionId) : ({ kind: "closed" } as const);
  if (found === "failed") return lookAtCheckoutAgain(env, claim, now + FIVE_MINUTES_MS);
  if (found.kind === "closed") return dropCheckout(env, claim);
  if (found.kind === "open") return lookAtCheckoutAgain(env, claim, now + FIVE_MINUTES_MS);
  const outcome = await syncAndTell(env, studioId, found.subscriptionId);
  if (outcome === "saved" || outcome === "nothing-to-do") return dropCheckout(env, claim);
  const isGivenUp = outcome === "not-paid-yet" && closedAt + GRACE_DAYS * DAY_MS < now;
  if (isGivenUp && (await cancelSubscription(env, found.subscriptionId))) return dropCheckout(env, claim);
  await lookAtCheckoutAgain(env, claim, now + FIVE_MINUTES_MS);
}

async function checkStudio(env: Env, { id, subscriptionId }: DueStudio, now: number): Promise<void> {
  const outcome = await syncAndTell(env, id, subscriptionId);
  if (outcome !== "try-again") return;
  const [studio, { isTakenBack }] = await Promise.all([findStudio(env, id), findPaymentHistory(env, subscriptionId, null)]);
  const ending = studio ? endOverdue(studio, isTakenBack, now) : null;
  if (studio && ending) await saveStudio(env, studio, ending, null, now);
  await lookAtStudioAgain(env, id, now + HOUR_MS);
}

async function forEach<Item>(what: string, items: Item[], work: (item: Item) => Promise<void>): Promise<void> {
  for (const item of items) {
    try {
      await work(item);
    } catch (error) {
      console.error(`${what} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
}

export async function checkStudios(env: Env, now = Date.now()): Promise<void> {
  await settleAll(env, now);
  await forEach("studio checkout check", await dueCheckouts(env, now), (checkout) => settleCheckout(env, checkout, now));
  await forEach("studio check", await dueStudios(env, now), (studio) => checkStudio(env, studio, now));
  await forEach("studio email", await untoldStudios(env, now), (id) => tellStudio(env, id, now));
  await forEach("studio storage email", await runningStudioUsage(env, now), (usage) => tellAboutStorage(env, usage));
}
