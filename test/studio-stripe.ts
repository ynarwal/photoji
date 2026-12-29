import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { vi } from "vitest";
import { app } from "../src/index";
import { OUR_SITE, sendWebhook, signIn, type Mail, type StripeCall } from "./stripe-events";

export const DAY = 24 * 60 * 60 * 1000;
export const ORIGIN = "https://example.com";

const seconds = (time: number) => Math.floor(time / 1000);
export const wholeSeconds = (time: number) => seconds(time) * 1000;

type Metadata = Record<string, string>;
type Invoice = { status: "paid" | "draft" | "open"; paymentIntent: string; isFirst: boolean; paidAt: number };
export type FakeSubscription = {
  id: string;
  customer: string;
  metadata: Metadata;
  status: string;
  periodEnd: number;
  cancelAt: number | null;
  endedAt: number | null;
  endReason: string | null;
  invoice: Invoice;
};
type FakeSession = { id: string; status: "open" | "complete" | "expired"; subscription: string | null; email: string; metadata: Metadata };

export class FakeStripe {
  calls: StripeCall[] = [];
  mails: Mail[] = [];
  subscriptions = new Map<string, FakeSubscription>();
  sessions = new Map<string, FakeSession>();
  refunded = new Set<string>();
  failing = new Set<string>();
  beforeAnswer: ((path: string) => Promise<void>) | null = null;
  mailWorks = true;
  hasMovedAccount = false;
  #made = 0;

  constructor() {
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => this.#answer(new URL(String(input)), init));
  }

  subscribe(name: string, email: string, { site = OUR_SITE, paidAt = Date.now() }: { site?: string; paidAt?: number } = {}): FakeSubscription {
    const subscription: FakeSubscription = {
      id: `sub_${name}`,
      customer: `cus_${name}`,
      metadata: { site, kind: "studio", host_email: email },
      status: "active",
      periodEnd: wholeSeconds(paidAt) + 30 * DAY,
      cancelAt: null,
      endedAt: null,
      endReason: null,
      invoice: { status: "paid", paymentIntent: `pi_${name}_1`, isFirst: true, paidAt: wholeSeconds(paidAt) },
    };
    this.subscriptions.set(subscription.id, subscription);
    return subscription;
  }

  renew(subscription: FakeSubscription, month: number, status: Invoice["status"] = "paid"): void {
    const paidAt = subscription.periodEnd;
    subscription.periodEnd = paidAt + 30 * DAY;
    subscription.invoice = { status, paymentIntent: `${subscription.id.replace("sub", "pi")}_${month}`, isFirst: false, paidAt };
  }

  end(subscription: FakeSubscription, reason = "cancellation_requested", at = Date.now()): void {
    subscription.status = "canceled";
    subscription.endedAt = wholeSeconds(at);
    subscription.endReason = reason;
  }

  pay(sessionId: string, name: string): FakeSubscription {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`There is no session ${sessionId}`);
    const subscription = this.subscribe(name, session.email);
    session.status = "complete";
    session.subscription = subscription.id;
    return subscription;
  }

  callsTo(method: string, path: string): StripeCall[] {
    return this.calls.filter((call) => call.method === method && call.path.startsWith(path));
  }

  mailsTo(address: string): Mail[] {
    return this.mails.filter(({ to }) => to === address);
  }

  async #answer(url: URL, init: RequestInit | undefined): Promise<Response> {
    if (url.hostname === "api.resend.com") return this.#email(init);
    if (url.hostname !== "api.stripe.com") throw new Error(`Nothing should ask ${url.hostname}`);
    const method = init?.method ?? "GET";
    const sent = Object.fromEntries(new URLSearchParams(method === "GET" ? url.search : String(init?.body ?? "")));
    this.calls.push({ method, path: url.pathname, sent });
    await this.beforeAnswer?.(url.pathname);
    const isFailing = [...this.failing].some((what) => `${method} ${url.pathname}`.startsWith(what));
    if (isFailing) return Response.json({ error: { type: "api_error", code: "down" } }, { status: 500 });
    const isAskedByOldId = this.hasMovedAccount && method !== "POST" && url.pathname.split("/").length > 3 && url.pathname !== "/v1/checkout/sessions";
    return isAskedByOldId ? missing() : this.#respond(method, url, sent);
  }

  #email(init: RequestInit | undefined): Response {
    if (!this.mailWorks) return Response.json({}, { status: 500 });
    this.mails.push(JSON.parse(String(init?.body)) as Mail);
    return Response.json({ id: "email" });
  }

  #respond(method: string, url: URL, sent: Record<string, string>): Response {
    const [, , kind, id = ""] = url.pathname.split("/");
    if (kind === "subscriptions") return this.#subscription(method, id);
    if (kind === "refunds") return this.#refund(sent.payment_intent ?? "");
    if (kind === "charges") return Response.json({ data: [{ id: "ch_1", refunded: this.refunded.has(sent.payment_intent ?? "") }] });
    if (kind === "billing_portal") return Response.json({ id: "bps_1", url: `https://billing.stripe.com/p/session/${sent.customer}` });
    if (kind === "checkout" && method === "POST") return this.#openSession(sent);
    if (kind === "checkout" && url.pathname.split("/")[4]) return this.#readSession(url.pathname.split("/")[4] ?? "");
    if (kind === "checkout") return Response.json({ data: [] });
    throw new Error(`The fake Stripe has no ${method} ${url.pathname}`);
  }

  #refund(paymentIntent: string): Response {
    if (this.refunded.has(paymentIntent)) return Response.json({ error: { type: "invalid_request_error", code: "charge_already_refunded" } }, { status: 400 });
    this.refunded.add(paymentIntent);
    return Response.json({ id: "re_1" });
  }

  #openSession(sent: Record<string, string>): Response {
    this.#made += 1;
    const id = `cs_studio_${this.#made}`;
    this.sessions.set(id, { id, status: "open", subscription: null, email: sent.customer_email ?? "", metadata: {} });
    return Response.json({ id, url: `https://checkout.stripe.com/c/pay/${id}` });
  }

  #readSession(id: string): Response {
    const session = this.sessions.get(id);
    return session ? Response.json({ id, status: session.status, subscription: session.subscription }) : missing();
  }

  #subscription(method: string, id: string): Response {
    const subscription = this.subscriptions.get(id);
    if (!subscription) return missing();
    if (method === "DELETE" && subscription.status === "canceled") return missing();
    if (method === "DELETE") this.end(subscription);
    return Response.json(subscriptionAnswer(subscription));
  }
}

function missing(): Response {
  return Response.json({ error: { type: "invalid_request_error", code: "resource_missing" } }, { status: 404 });
}

export function subscriptionAnswer({ id, customer, metadata, status, periodEnd, cancelAt, endedAt, endReason, invoice }: FakeSubscription) {
  const isPaid = invoice.status === "paid";
  return {
    id,
    object: "subscription",
    customer,
    metadata,
    status,
    cancel_at: cancelAt === null ? null : seconds(cancelAt),
    cancel_at_period_end: false,
    ended_at: endedAt === null ? null : seconds(endedAt),
    cancellation_details: { reason: endReason },
    items: { data: [{ current_period_end: seconds(periodEnd) }] },
    latest_invoice: {
      status: invoice.status,
      billing_reason: invoice.isFirst ? "subscription_create" : "subscription_cycle",
      status_transitions: { paid_at: isPaid ? seconds(invoice.paidAt) : null },
      payments: { data: [{ status: isPaid ? "paid" : "open", payment: { type: "payment_intent", payment_intent: invoice.paymentIntent } }] },
    },
  };
}

const message = (type: string, object: object) => JSON.stringify({ id: `evt_${type.replaceAll(".", "_")}`, type, data: { object } });

export const says = {
  checkoutDone: ({ id, metadata }: FakeSubscription) => message("checkout.session.completed", { id: "cs_done", mode: "subscription", subscription: id, payment_status: "paid", amount_total: 1900, currency: "usd", payment_intent: null, metadata }),
  changed: (subscription: FakeSubscription) => message("customer.subscription.updated", subscriptionAnswer(subscription)),
  created: (subscription: FakeSubscription) => message("customer.subscription.created", subscriptionAnswer(subscription)),
  deleted: (subscription: FakeSubscription) => message("customer.subscription.deleted", subscriptionAnswer(subscription)),
  invoice: (type: "paid" | "payment_failed", { id, metadata }: FakeSubscription) => message(`invoice.${type}`, { id: "in_1", object: "invoice", parent: { type: "subscription_details", subscription_details: { subscription: id, metadata } } }),
  oldInvoice: (type: "paid" | "payment_failed", { id, metadata }: FakeSubscription) => message(`invoice.${type}`, { id: "in_1", object: "invoice", subscription: id, subscription_details: { metadata } }),
  refunded: (paymentIntent: string) => message("charge.refunded", { id: "ch_1", object: "charge", payment_intent: paymentIntent, refunded: true, metadata: {} }),
  disputed: (paymentIntent: string, status = "lost") => message("charge.dispute.closed", { id: "du_1", object: "dispute", payment_intent: paymentIntent, status, metadata: {} }),
};

export type StudioRow = { id: number; state: string; subscription_id: string | null; paid_until: number | null; works_until: number; why_ended: string | null; check_at: number | null };

export const studioOf = (email: string) => env.DB.prepare("SELECT id, state, subscription_id, paid_until, works_until, why_ended, check_at FROM studios WHERE email = ?").bind(email).first<StudioRow>();

export async function startStudio(stripe: FakeStripe, name: string, email: string, paidAt?: number): Promise<FakeSubscription> {
  const subscription = stripe.subscribe(name, email, paidAt === undefined ? {} : { paidAt });
  const status = await sendWebhook(says.checkoutDone(subscription));
  if (status !== 204) throw new Error(`Starting the studio answered ${status}`);
  return subscription;
}

export async function clearStudios(): Promise<void> {
  await env.DB.batch(["studios", "studio_checkouts", "studio_payments"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
}

type Visit = { method?: "GET" | "POST"; form?: Record<string, string> | FormData; flag?: string | null; country?: string; cookie?: string };

export async function visit(path: string, email: string | null, { method = "GET", form = {}, flag = "on", country = "US", cookie = "" }: Visit = {}): Promise<Response> {
  const cookies = [cookie, email === null ? "" : await signIn(email)].filter(Boolean).join("; ");
  const posted = form instanceof FormData ? form : new URLSearchParams(form);
  const request = new Request(`${ORIGIN}${path}`, { method, redirect: "manual", headers: { cookie: cookies }, body: method === "POST" ? posted : undefined, cf: { country } } as RequestInit);
  const context = createExecutionContext();
  const response = await app.fetch(request, flag === null ? env : { ...env, FEATURE_FLAG_STUDIO: flag }, context);
  await waitOnExecutionContext(context);
  return response;
}

export function moveTime(by: number): void {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + by });
}
