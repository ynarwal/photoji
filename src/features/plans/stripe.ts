import { EMAIL_PATTERN } from "../../core/email";
import { MAIN_HOSTNAMES } from "../../core/site";
import { parsePackCount, type PackCount } from "./packs";
import { parseCurrency, type Currency } from "./prices";

const SITE_MARK = new URL(SITE_ORIGIN).hostname;

export function isOurMark(mark: unknown, hostnames = MAIN_HOSTNAMES): boolean {
  return typeof mark === "string" && mark !== "" && hostnames.includes(mark);
}

type Order = { email: string; cents: number; currency: Currency; name: string; successUrl: string; cancelUrl: string; metadata: Record<string, string>; reference?: string };
type StripeError = { error?: { type?: string; code?: string } };
type CheckoutSession = StripeError & { id?: unknown; url?: unknown };
export type OpenedCheckout = { sessionId: string; url: string };

// A minute over Stripe's shortest, so a slow request never asks for less than it allows. A stale tab's page is gone before the host can pay twice.
const CHECKOUT_OPEN_S = 31 * 60;

// Opens Stripe's hosted payment page, the only place that sees card details, and returns its address.
// Logs Stripe's error type and code but not its message, which can repeat what we sent, such as the host's email.
export async function openCheckout(env: Env, order: Order): Promise<string | null> {
  const params = checkoutParams(order, "payment", closesAt(Date.now()));
  if (order.reference) params.set("client_reference_id", order.reference);
  params.set("payment_intent_data[metadata][site]", SITE_MARK);
  const opened = await createCheckout(env, params);
  return opened?.url ?? null;
}

export function closesAt(now: number): number {
  return now + CHECKOUT_OPEN_S * 1000;
}

export async function openMonthlyCheckout(env: Env, order: Order, closes: number): Promise<OpenedCheckout | null> {
  const params = checkoutParams(order, "subscription", closes);
  params.set("line_items[0][price_data][recurring][interval]", "month");
  for (const [key, value] of Object.entries(marked(order.metadata))) params.set(`subscription_data[metadata][${key}]`, value);
  return createCheckout(env, params);
}

function marked(metadata: Record<string, string>): Record<string, string> {
  return { ...metadata, site: SITE_MARK };
}

function checkoutParams(order: Order, mode: "payment" | "subscription", closes: number): URLSearchParams {
  const params = new URLSearchParams({
    mode,
    // New Stripe accounts have this on, which makes Stripe the seller and refuses an item with no tax code.
    "managed_payments[enabled]": "false",
    expires_at: String(Math.floor(closes / 1000)),
    customer_email: order.email,
    success_url: order.successUrl,
    cancel_url: order.cancelUrl,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": order.currency,
    "line_items[0][price_data][unit_amount]": String(order.cents),
    "line_items[0][price_data][product_data][name]": order.name,
  });
  for (const [key, value] of Object.entries(marked(order.metadata))) params.set(`metadata[${key}]`, value);
  return params;
}

async function createCheckout(env: Env, params: URLSearchParams): Promise<OpenedCheckout | null> {
  try {
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "content-type": "application/x-www-form-urlencoded" },
      body: params,
    });
    const session = await res.json<CheckoutSession>().catch((): CheckoutSession => ({}));
    if (res.ok && typeof session.id === "string" && typeof session.url === "string") return { sessionId: session.id, url: session.url };
    console.error(`checkout failed: status ${res.status}, type ${session.error?.type ?? "none"}, code ${session.error?.code ?? "none"}`);
  } catch (error) {
    console.error(`checkout failed: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  return null;
}

const SIGNATURE_TOLERANCE_S = 300;

function hexBytes(hex: string): Uint8Array | null {
  if (!/^([0-9a-f]{2})+$/.test(hex)) return null;
  return new Uint8Array((hex.match(/../g) ?? []).map((pair) => parseInt(pair, 16)));
}

// Stripe signs `${timestamp}.${body}` with HMAC-SHA256 and sends "t=...,v1=...[,v1=...]" in Stripe-Signature.
export async function isSignedByStripe(body: string, header: string | null, secret: string | undefined, now: number): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = header.split(",").map((part) => part.split("="));
  const timestamp = parts.find(([key]) => key === "t")?.[1] ?? "";
  const isFresh = /^\d+$/.test(timestamp) && Math.abs(now / 1000 - Number(timestamp)) <= SIGNATURE_TOLERANCE_S;
  if (!isFresh) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signed = new TextEncoder().encode(`${timestamp}.${body}`);
  for (const [name, value] of parts) {
    const signature = name === "v1" && value ? hexBytes(value) : null;
    if (signature && (await crypto.subtle.verify("HMAC", key, signature, signed))) return true;
  }
  return false;
}

const EVENT_KIND = "photo_event";
const PACK_KIND = "event_pack";

export function eventMetadata(eventId: number): Record<string, string> {
  return { kind: EVENT_KIND, event_id: String(eventId) };
}

export function packMetadata(events: PackCount, hostEmail: string): Record<string, string> {
  return { kind: PACK_KIND, host_email: hostEmail, events: String(events) };
}

// paymentIntent is the Stripe payment a later refund names, or null when Stripe sent none.
type Paid = { sessionId: string; paymentIntent: string | null; amount: number; currency: Currency };
export type Payment = { kind: "event"; eventId: number } & Paid;
export type PackPurchase = { kind: "pack"; hostEmail: string; events: PackCount } & Paid;
export type UnreadPurchase = { kind: "unread"; sessionId: string };
export type Purchase = Payment | PackPurchase | UnreadPurchase;

type Metadata = { site?: unknown; kind?: unknown; host_email?: unknown; events?: unknown; event_id?: unknown };
type StripeObject = { id?: unknown; amount_total?: unknown; currency?: unknown; payment_status?: unknown; payment_intent?: unknown; refunded?: unknown; status?: unknown; metadata?: Metadata };
export type StripeEvent = { id?: unknown; type?: unknown; data?: { object?: StripeObject } };

export function parseEvent(body: string): StripeEvent | null {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function paymentIntentOf(object: StripeObject): string | null {
  return typeof object.payment_intent === "string" && object.payment_intent ? object.payment_intent : null;
}

// Stripe sends charge.refunded for each refund, and sets refunded once the whole charge has been given back.
// A dispute the host's bank decides for them takes the whole payment back too, so it counts as a full refund.
export type FullRefund = { paymentIntent: string; mayBeOurs: boolean; by: "refund" | "dispute" };

export function parseFullRefund(body: string): FullRefund | null {
  const parsed = parseEvent(body);
  const object = parsed?.data?.object;
  const isFullRefund = parsed?.type === "charge.refunded" && object?.refunded === true;
  const isLostDispute = parsed?.type === "charge.dispute.closed" && object?.status === "lost";
  const paymentIntent = object && (isFullRefund || isLostDispute) ? paymentIntentOf(object) : null;
  return paymentIntent ? { paymentIntent, mayBeOurs: isLostDispute || isOurMark(object?.metadata?.site), by: isLostDispute ? "dispute" : "refund" } : null;
}

type SessionList = { data?: { id?: unknown; metadata?: Metadata }[] };
export type FoundCheckout = { sessionId: string; bought: "event" | "pack" };

// Returns null when the payment wasn't made on this site, and "failed" when Stripe couldn't answer, so the webhook is retried.
export async function findCheckout(env: Env, paymentIntent: string): Promise<FoundCheckout | null | "failed"> {
  const url = `https://api.stripe.com/v1/checkout/sessions?${new URLSearchParams({ payment_intent: paymentIntent, limit: "1" })}`;
  try {
    const res = await fetch(url, { headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` } });
    if (!res.ok) {
      console.error(`refund lookup failed: status ${res.status}`);
      return "failed";
    }
    const session = (await res.json<SessionList>()).data?.[0];
    if (typeof session?.id !== "string" || !isOurMark(session.metadata?.site)) return null;
    return { sessionId: session.id, bought: session.metadata?.kind === PACK_KIND ? "pack" : "event" };
  } catch (error) {
    console.error(`refund lookup failed: ${error instanceof Error ? error.message : "unknown error"}`);
    return "failed";
  }
}

async function checkoutPaymentIntent(env: Env, sessionId: string): Promise<string | null> {
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, { headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` } });
  if (!res.ok) {
    console.error(`refund failed: checkout lookup status ${res.status}`);
    return null;
  }
  return paymentIntentOf(await res.json<StripeObject>());
}

// Refunds all of a Checkout session's payment, in the currency it was paid in, and returns the payment refunded or null when Stripe didn't.
// A payment Stripe says was already refunded in full counts as refunded.
// paymentIntent is null for a purchase made before we kept it, so Stripe is asked for it.
export async function refundCheckout(env: Env, sessionId: string, paymentIntent: string | null): Promise<string | null> {
  try {
    const intent = paymentIntent ?? (await checkoutPaymentIntent(env, sessionId));
    if (!intent) return null;
    return (await refundPayment(env, intent)) ? intent : null;
  } catch (error) {
    console.error(`refund failed: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  return null;
}

export async function refundPayment(env: Env, paymentIntent: string): Promise<boolean> {
  try {
    const res = await fetch("https://api.stripe.com/v1/refunds", {
      method: "POST",
      headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ payment_intent: paymentIntent, reason: "requested_by_customer" }),
    });
    if (res.ok) return true;
    const body = await res.json<StripeError>().catch((): StripeError => ({}));
    if (body.error?.code === "charge_already_refunded") return true;
    console.error(`refund failed: status ${res.status}, type ${body.error?.type ?? "none"}, code ${body.error?.code ?? "none"}`);
  } catch (error) {
    console.error(`refund failed: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  return false;
}

// A bank debit completes checkout unpaid, and the second event follows days later when the money arrives.
const PAYMENT_EVENTS: unknown[] = ["checkout.session.completed", "checkout.session.async_payment_succeeded"];

export function parsePurchase(body: string): Purchase | null {
  const parsed = parseEvent(body);
  const session = parsed?.data?.object;
  const isPaidCheckout = PAYMENT_EVENTS.includes(parsed?.type) && session?.payment_status === "paid";
  if (!isPaidCheckout || typeof session.id !== "string" || !session.id || !isOurMark(session.metadata?.site)) return null;
  const { amount_total: amount, metadata = {} } = session;
  const currency = parseCurrency(session.currency);
  const unread: UnreadPurchase = { kind: "unread", sessionId: session.id };
  if (!currency || !isWholeAmount(amount)) return unread;
  const paid = { sessionId: session.id, paymentIntent: paymentIntentOf(session), amount, currency };
  if (metadata.kind === EVENT_KIND) return parseEventPayment(paid, metadata) ?? unread;
  if (metadata.kind === PACK_KIND) return parsePackPurchase(paid, metadata) ?? unread;
  return unread;
}

function isWholeAmount(amount: unknown): amount is number {
  return typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0;
}

function parseEventPayment(paid: Paid, { event_id: eventId }: Metadata): Payment | null {
  return typeof eventId === "string" && /^\d+$/.test(eventId) ? { kind: "event", ...paid, eventId: Number(eventId) } : null;
}

function parsePackPurchase(paid: Paid, { host_email: hostEmail, events }: Metadata): PackPurchase | null {
  const count = parsePackCount(events);
  const isEmail = typeof hostEmail === "string" && EMAIL_PATTERN.test(hostEmail);
  return isEmail && count ? { kind: "pack", ...paid, hostEmail, events: count } : null;
}
