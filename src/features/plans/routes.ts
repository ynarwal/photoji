import { Hono } from "hono";
import { HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { badRequest, formatCount, requestCountry } from "../../core/html";
import { ownedEventGate, sessionEmail, sessionHash, type OwnedEvent } from "../../core/host-session";
import { addPackCredits, findCreditSession, findPackCredits, recordReturn, refundCredits, refundEarly, refundEventPayment, spendPackCredit, upgradeEvent, type RefundedPayment } from "./queries";
import { checkoutCurrency, readForm, refundFailed, toCheckout, unknownCurrency } from "./checkout-form";
import { eventMetadata, findCheckout, isSignedByStripe, openCheckout, packMetadata, parseFullRefund, parsePurchase, refundCheckout, type FullRefund, type Payment } from "./stripe";
import { findRefundablePayment } from "./event-refunds/queries";
import { emailHostAboutRefund } from "./refund-email";
import { claimPackRefund, findRefundablePacks, releasePackRefund } from "./pack-refunds/queries";
import { packCost, parsePackCount, START_COUNT } from "./packs";
import { canBuy, PAID_PHOTOS } from "./plan";
import { currencyFor, EVENT_PRICES, price, REFUND_DAYS, type Currency } from "./prices";
import { packsPage } from "./packs-page";
import { isStudioOn, onSaleFor, STUDIO_PATH } from "../../core/studio-sale";
import { routes as studioRoutes } from "./studio/routes";
import { goToPlanCheckout } from "./studio/start";
import { applyStudioMessage, applyStudioRefund, type SyncOutcome } from "./studio/sync";
import { parseStudioMessage } from "./studio/stripe";

const PACKS_PATH = "/host/packs";
const BACK_TO_PACKS = { path: PACKS_PATH, label: "Back to event packs" };

export const routes = new Hono<AppEnv>();

routes.post(`${HOST_EVENT_BASE_PATH}/upgrade`, ownedEventGate(), (c) => startCheckout(c.req.raw, c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/use-prepaid`, ownedEventGate(), (c) => usePrepaidEvent(c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/refund`, ownedEventGate(), (c) => refundEvent(c.env, c.var.event));
routes.get(PACKS_PATH, (c) => showPacks(c.req.raw, c.env));
routes.post(PACKS_PATH, (c) => buyPack(c.req.raw, c.env));
routes.post(`${PACKS_PATH}/refund`, (c) => refundPack(c.req.raw, c.env));
routes.post("/stripe/webhook", (c) => stripeWebhook(c.req.raw, c.env));
routes.route("/", studioRoutes);

function seeOther(location: string): Response {
  return new Response(null, { status: 303, headers: { location } });
}

const eventPath = ({ id }: OwnedEvent) => `/host/events/${id}`;
const backToPrice = (event: OwnedEvent) => ({ path: `${eventPath(event)}/upgrade`, label: "Back to the price" });

async function startCheckout(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  if (!canBuy(event)) return badRequest("This event is already paid for.");
  const onSale = onSaleFor(event, isStudioOn(env));
  if (onSale === "nothing") return badRequest("Paid events for companies aren’t sold for now.", 403);
  const form = await readForm(request);
  const shownOffer = form?.get("buy") === "plan" ? "plan" : "event";
  if (shownOffer !== onSale) return seeOther(backToPrice(event).path);
  const currency = checkoutCurrency(form, request);
  if (!currency) return unknownCurrency();
  return onSale === "plan" ? buyPlan(request, env, event, currency) : buyEvent(request, env, event, currency);
}

function buyPlan(request: Request, env: Env, event: OwnedEvent, currency: Currency): Promise<Response> {
  const cancelled = eventPath(event);
  const paid = `${cancelled}?checkout=plan`;
  return goToPlanCheckout(request, env, { email: event.signed_in_email, currency }, { paid, cancelled, alreadyRunning: paid, failed: backToPrice(event) });
}

// The plan changes later, when Stripe's signed webhook confirms payment.
async function buyEvent(request: Request, env: Env, event: OwnedEvent, currency: Currency): Promise<Response> {
  const eventUrl = new URL(request.url).origin + eventPath(event);
  const checkoutUrl = await openCheckout(env, {
    email: event.signed_in_email,
    cents: EVENT_PRICES[currency],
    currency,
    name: `Photo event, up to ${formatCount(PAID_PHOTOS)} photos`,
    successUrl: `${eventUrl}?checkout=done`,
    cancelUrl: eventUrl,
    metadata: eventMetadata(event.id),
    reference: String(event.id),
  });
  return toCheckout(checkoutUrl, backToPrice(event));
}

async function usePrepaidEvent(env: Env, event: OwnedEvent): Promise<Response> {
  if (!canBuy(event)) return badRequest("This event is already paid for.");
  const outcome = await spendPackCredit(env, event.id, event.signed_in_email);
  if (outcome === "none-left") return badRequest("You have no prepaid events left.");
  return seeOther(`${eventPath(event)}?checkout=prepaid`);
}

async function refundEvent(env: Env, event: OwnedEvent): Promise<Response> {
  const payment = await findRefundablePayment(env, event.id, Date.now());
  if (!payment) return badRequest(`This event can’t be refunded. An event is refunded only within ${REFUND_DAYS} days of paying for it.`);
  const paymentIntent = await refundCheckout(env, payment.sessionId, payment.paymentIntent);
  if (!paymentIntent) return refundFailed("your event", "Your event is still paid for.", { path: eventPath(event), label: "Back to your event" });
  await reportEventRefund(env, await refundEventPayment(env, paymentIntent));
  return seeOther(`${eventPath(event)}?refunded`);
}

async function showPacks(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const picked = parsePackCount(url.searchParams.get("events"));
  const next = picked ? `${PACKS_PATH}?events=${picked}` : PACKS_PATH;
  const toLogin = () => Response.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, url).href, 302);
  const boughtSession = url.searchParams.get("bought");
  const tokenHash = await sessionHash(request);
  if (tokenHash === null) return toLogin();
  const [email, credits, refundable] = await Promise.all([
    sessionEmail(request, env),
    findPackCredits(env, tokenHash, boughtSession),
    findRefundablePacks(env, tokenHash, Date.now()),
  ]);
  if (!email) return toLogin();
  const isRefunded = url.searchParams.get("refunded") !== null;
  const isSold = !isStudioOn(env);
  const hasNothingToShow = credits.total === 0 && boughtSession === null && !isRefunded;
  if (!isSold && hasNothingToShow) return seeOther(STUDIO_PATH);
  return packsPage({ isSold, email, currency: currencyFor(requestCountry(request)), start: picked ?? START_COUNT, credits, refundable, isReturning: boughtSession !== null, isRefunded });
}

// The credits come out before Stripe is asked, so none can be spent meanwhile, and go back if Stripe refuses.
async function refundPack(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const sessionId = (await readForm(request))?.get("pack");
  const claim = typeof sessionId === "string" && sessionId ? await claimPackRefund(env, email, sessionId, Date.now()) : null;
  if (!claim) return badRequest(`This pack can’t be refunded. A pack is refunded only within ${REFUND_DAYS} days and before any of its events are used.`);
  const paymentIntent = await refundCheckout(env, claim.sessionId, claim.paymentIntent);
  if (!paymentIntent) {
    await releasePackRefund(env, claim);
    return refundFailed("your pack", "Your events are still here.", BACK_TO_PACKS);
  }
  await refundCredits(env, claim.sessionId, paymentIntent);
  return seeOther(`${PACKS_PATH}?refunded`);
}

async function buyPack(request: Request, env: Env): Promise<Response> {
  if (isStudioOn(env)) return badRequest("Event packs are no longer sold. The monthly plan covers every event you shoot, for one price.", 403);
  const email = await sessionEmail(request, env);
  if (!email) return Response.redirect(new URL("/login", request.url).href, 302);
  const form = await readForm(request);
  const events = parsePackCount(form?.get("events"));
  if (!events) return badRequest("Please reload the page, then pick how many events you want.");
  const currency = checkoutCurrency(form, request);
  if (!currency) return unknownCurrency();
  const packsUrl = `${new URL(request.url).origin}${PACKS_PATH}`;
  const checkoutUrl = await openCheckout(env, {
    email,
    cents: packCost(events, currency).total,
    currency,
    name: `Pack of ${events} photo events, up to ${formatCount(PAID_PHOTOS)} photos each`,
    // Stripe fills in the session id, which is how the page knows whether this pack has arrived.
    successUrl: `${packsUrl}?bought={CHECKOUT_SESSION_ID}`,
    cancelUrl: packsUrl,
    metadata: packMetadata(events, email),
  });
  return toCheckout(checkoutUrl, BACK_TO_PACKS);
}

async function stripeWebhook(request: Request, env: Env): Promise<Response> {
  const body = await request.text();
  const isSigned = await isSignedByStripe(body, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET, Date.now());
  if (!isSigned) return new Response("Bad signature", { status: 400, headers: { "content-type": "text/plain" } });
  const refund = parseFullRefund(body);
  if (refund) return applyRefund(env, refund);
  const studioMessage = parseStudioMessage(body);
  if (studioMessage) return studioAnswer(await applyStudioMessage(env, studioMessage));
  const purchase = parsePurchase(body);
  if (purchase?.kind === "unread") return refuseUnread(purchase.sessionId);
  if (purchase?.kind === "event") return applyPayment(env, purchase);
  if (purchase?.kind === "pack") await addPackCredits(env, purchase);
  return new Response(null, { status: 204 });
}

function askToRetry(reason: string): Response {
  return new Response(reason, { status: 500, headers: { "content-type": "text/plain" } });
}

function studioAnswer(outcome: SyncOutcome): Response {
  return outcome === "try-again" ? askToRetry("Subscription not read") : new Response(null, { status: 204 });
}

function logEventRefund(refunded: RefundedPayment | null): void {
  if (refunded?.outcome === "free-again") console.log(`refund of ${refunded.sessionId} moved event ${refunded.eventId} back from ${refunded.from} to free, expiring ${new Date(refunded.event.expires_at).toISOString()}`);
  if (refunded?.outcome === "studio-again") console.log(`refund of ${refunded.sessionId} moved event ${refunded.eventId} back from ${refunded.from} to studio, expiring ${new Date(refunded.event.expires_at).toISOString()}`);
  if (refunded?.outcome === "moved-back") console.log(`refund of ${refunded.sessionId} moved event ${refunded.eventId} back from ${refunded.from} to ${refunded.to}`);
  if (refunded?.outcome === "plan-kept") {
    console.warn(`refund of ${refunded.sessionId} left event ${refunded.eventId} on ${refunded.eventPlan}, because it has moved on from the ${refunded.bought} this payment bought`);
  }
}

async function reportEventRefund(env: Env, refunded: RefundedPayment | null): Promise<void> {
  logEventRefund(refunded);
  if (refunded?.outcome === "free-again") await emailHostAboutRefund(env, refunded.event, "free");
  if (refunded?.outcome === "studio-again") await emailHostAboutRefund(env, refunded.event, "studio");
}

// A refunded pack loses its unused credits, and a refunded event payment moves its event back to the plan it had.
async function applyRefund(env: Env, { paymentIntent, mayBeOurs, by }: FullRefund): Promise<Response> {
  const done = new Response(null, { status: 204 });
  const studioRefund = await applyStudioRefund(env, paymentIntent, by);
  if (studioRefund !== "not-a-studio-payment") return studioAnswer(studioRefund);
  const creditSession = await findCreditSession(env, paymentIntent);
  if (creditSession) return removeCredits(env, creditSession, paymentIntent);
  const eventPayment = await refundEventPayment(env, paymentIntent);
  await reportEventRefund(env, eventPayment);
  if (eventPayment || !mayBeOurs) return done;
  const checkout = await findCheckout(env, paymentIntent);
  if (checkout === "failed") return askToRetry("Refund lookup failed");
  if (checkout?.bought === "pack") return removeCredits(env, checkout.sessionId, paymentIntent);
  if (checkout?.bought === "event") await reportEventRefund(env, await refundEarly(env, checkout.sessionId, paymentIntent));
  return done;
}

async function removeCredits(env: Env, sessionId: string, paymentIntent: string): Promise<Response> {
  const removed = await refundCredits(env, sessionId, paymentIntent);
  console.log(`refund of ${sessionId} removed ${removed} unused credits`);
  return new Response(null, { status: 204 });
}

// Answers 500 so Stripe sends it again for three days, by when a version that can read it may be live.
function refuseUnread(sessionId: string): Response {
  console.error(`payment ${sessionId} was made here, but this version can't read what it bought, so Stripe will send it again`);
  return askToRetry("Unknown purchase");
}

// Gives back money that bought nothing: a second payment for an event that is already paid for, or one for an event that is gone.
// A refund Stripe refused answers 500, so Stripe sends the webhook again.
async function applyPayment(env: Env, payment: Payment): Promise<Response> {
  const done = new Response(null, { status: 204 });
  const { planBefore, isApplied, isGivenBack } = await upgradeEvent(env, payment);
  const boughtNothing = planBefore === null || isApplied === false;
  if (!boughtNothing || isGivenBack) return done;
  const problem = `payment ${payment.sessionId} of ${price(payment.amount, payment.currency)} for event ${payment.eventId} bought nothing`;
  if (!payment.paymentIntent) {
    console.error(`${problem}, and Stripe named no payment to refund, so refund it by hand`);
    return done;
  }
  const refunded = await refundCheckout(env, payment.sessionId, payment.paymentIntent);
  if (!refunded) {
    console.error(`${problem}, and the refund failed, so Stripe will send the webhook again`);
    return askToRetry("Refund not made");
  }
  await recordReturn(env, payment.sessionId, payment.amount);
  console.log(`${problem}, so it was refunded`);
  return done;
}
