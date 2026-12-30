import { EMAIL_PATTERN } from "../../../core/email";
import { STUDIO_PRICES, type Currency } from "../prices";
import { isOurMark, openMonthlyCheckout, parseEvent, type OpenedCheckout } from "../stripe";
import type { SubscriptionNow } from "./state";

const API = "https://api.stripe.com/v1";
const PINNED_VERSION = "2025-03-31.basil";
const STUDIO_KIND = "studio";

type Buyer = { kind: "host"; email: string } | { kind: "unreadable" } | { kind: "of-another-site" };
export type StudioMessage = { messageId: string; subscriptionId: string | null; buyer: Buyer };

type Fields = Record<string, unknown>;

function fields(value: unknown): Fields {
  return typeof value === "object" && value !== null ? { ...value } : {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function millis(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) ? value * 1000 : null;
}

function subscriptionIn(type: string, object: Fields): { id: string | null; metadata: Fields } | null {
  if (type.startsWith("checkout.session.") && object.mode === "subscription") return { id: text(object.subscription), metadata: fields(object.metadata) };
  if (type.startsWith("customer.subscription.")) return { id: text(object.id), metadata: fields(object.metadata) };
  if (!type.startsWith("invoice.")) return null;
  const details = fields(fields(object.parent).subscription_details ?? object.subscription_details);
  const id = text(details.subscription) ?? text(object.subscription);
  return id === null ? null : { id, metadata: fields(details.metadata) };
}

function parseBuyer({ site, kind, host_email: hostEmail }: Fields): Buyer {
  const isOurs = isOurMark(site) && kind === STUDIO_KIND;
  if (!isOurs) return { kind: "of-another-site" };
  const email = text(hostEmail)?.trim().toLowerCase() ?? "";
  return EMAIL_PATTERN.test(email) ? { kind: "host", email } : { kind: "unreadable" };
}

export function parseStudioMessage(body: string): StudioMessage | null {
  const event = parseEvent(body);
  const found = typeof event?.type === "string" ? subscriptionIn(event.type, fields(event.data?.object)) : null;
  if (!found) return null;
  return { messageId: text(event?.id) ?? "with no id", subscriptionId: found.id, buyer: parseBuyer(found.metadata) };
}

function logFailure(what: string, reason: string): "failed" {
  console.error(`${what} failed: ${reason}`);
  return "failed";
}

async function ask(env: Env, what: string, path: string, init: RequestInit = {}): Promise<Fields | "failed" | "missing"> {
  try {
    const headers = { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "stripe-version": PINNED_VERSION };
    const res = await fetch(`${API}${path}`, { ...init, headers });
    const answer = fields(await res.json().catch(() => null));
    if (res.ok) return answer;
    const error = fields(answer.error);
    if (res.status === 404 && error.code === "resource_missing") return "missing";
    return logFailure(what, `status ${res.status}, type ${text(error.type) ?? "none"}, code ${text(error.code) ?? "none"}`);
  } catch (error) {
    return logFailure(what, error instanceof Error ? error.message : "unknown error");
  }
}

export async function readSubscription(env: Env, subscriptionId: string): Promise<SubscriptionNow | "failed" | "missing"> {
  const what = "studio subscription lookup";
  const answer = await ask(env, what, `/subscriptions/${encodeURIComponent(subscriptionId)}?${new URLSearchParams({ "expand[]": "latest_invoice.payments" })}`);
  if (answer === "failed" || answer === "missing") return answer;
  return parseSubscription(answer) ?? logFailure(what, "an answer this version can't read");
}

function firstOf(list: unknown): Fields {
  const { data } = fields(list);
  return Array.isArray(data) ? fields(data[0]) : {};
}

function paidIntentOf(invoice: Fields): string | null {
  const { data } = fields(invoice.payments);
  const paid = Array.isArray(data) ? data.map(fields).find(({ status }) => status === "paid") : undefined;
  return text(fields(paid?.payment).payment_intent);
}

export function parseSubscription(answer: Fields): SubscriptionNow | null {
  const [subscriptionId, customerId, status] = [text(answer.id), text(answer.customer), text(answer.status)];
  if (subscriptionId === null || customerId === null || status === null) return null;
  const named = { subscriptionId, customerId };
  if (status === "incomplete") return { ...named, kind: "not-started" };
  if (status === "canceled" || status === "incomplete_expired") {
    const isForNonPayment = fields(answer.cancellation_details).reason === "payment_failed";
    return { ...named, kind: "over", endedAt: millis(answer.ended_at) ?? Date.now(), isForNonPayment };
  }
  const paidUntil = millis(firstOf(answer.items).current_period_end);
  if (paidUntil === null) return null;
  const stopsAt = millis(answer.cancel_at) ?? (answer.cancel_at_period_end === true ? paidUntil : null);
  const invoice = fields(answer.latest_invoice);
  if (invoice.status !== "paid") return { ...named, kind: "unpaid", hasFailed: status === "past_due" || status === "unpaid", stopsAt };
  const paymentIntent = paidIntentOf(invoice);
  const paidAt = millis(fields(invoice.status_transitions).paid_at) ?? Date.now();
  const payment = paymentIntent === null ? null : { paymentIntent, isFirst: invoice.billing_reason === "subscription_create", paidAt };
  return { ...named, kind: "paid", paidUntil, stopsAt, payment };
}

export async function isPaymentRefunded(env: Env, paymentIntent: string): Promise<boolean | "failed"> {
  const answer = await ask(env, "studio payment lookup", `/charges?${new URLSearchParams({ payment_intent: paymentIntent, limit: "1" })}`);
  if (answer === "failed" || answer === "missing") return "failed";
  return firstOf(answer).refunded === true;
}

export async function cancelSubscription(env: Env, subscriptionId: string): Promise<boolean> {
  return (await ask(env, "studio cancellation", `/subscriptions/${encodeURIComponent(subscriptionId)}`, { method: "DELETE" })) !== "failed";
}

export type CheckoutNow = { kind: "open" } | { kind: "closed" } | { kind: "bought"; subscriptionId: string };

export async function readCheckout(env: Env, sessionId: string): Promise<CheckoutNow | "failed"> {
  const answer = await ask(env, "studio checkout lookup", `/checkout/sessions/${encodeURIComponent(sessionId)}`);
  if (answer === "failed") return "failed";
  if (answer === "missing") return { kind: "closed" };
  const subscriptionId = text(answer.subscription);
  if (answer.status === "complete" && subscriptionId !== null) return { kind: "bought", subscriptionId };
  return answer.status === "expired" ? { kind: "closed" } : { kind: "open" };
}

type StudioOrder = { email: string; currency: Currency; paidUrl: string; backUrl: string; closesAt: number };

export function openStudioCheckout(env: Env, { email, currency, paidUrl, backUrl, closesAt }: StudioOrder): Promise<OpenedCheckout | null> {
  const order = {
    email,
    cents: STUDIO_PRICES[currency],
    currency,
    name: "Monthly plan, every event you shoot",
    successUrl: paidUrl,
    cancelUrl: backUrl,
    metadata: { kind: STUDIO_KIND, host_email: email },
  };
  return openMonthlyCheckout(env, order, closesAt);
}

export async function openCustomerPage(env: Env, customerId: string, returnUrl: string): Promise<string | null> {
  const body = new URLSearchParams({ customer: customerId, return_url: returnUrl });
  const answer = await ask(env, "studio customer page", "/billing_portal/sessions", { method: "POST", body });
  return answer === "failed" || answer === "missing" ? null : text(answer.url);
}
