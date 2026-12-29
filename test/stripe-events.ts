import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { vi } from "vitest";
import { hashToken } from "../src/core/host-session";
import { TODAY } from "./today";

export const ORIGIN = "https://example.com";
export const OUR_SITE = new URL(SITE_ORIGIN).hostname;

export async function signIn(email: string): Promise<string> {
  const session = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(session), email, Date.now() + 3600_000).run();
  return `session=${session}`;
}

type EventColumns = Record<string, string | number | null>;

export async function addEvent(email: string, columns: EventColumns = {}): Promise<{ id: number; token: string }> {
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = { host_email: email, name: "Gala", event_date: TODAY, share_token: token, created_at: Date.now(), expires_at: Date.now() + 30 * 86_400_000, plan: "free", ...columns };
  const names = Object.keys(row);
  const id = await env.DB.prepare(`INSERT INTO events (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")}) RETURNING id`).bind(...Object.values(row)).first<number>("id");
  if (id === null) throw new Error("The event was not added");
  return { id, token };
}

export async function addPhotos(eventId: number, photos: number): Promise<void> {
  await env.DB.prepare(
    `WITH RECURSIVE seq(n) AS (SELECT 1 WHERE ?1 > 0 UNION ALL SELECT n + 1 FROM seq WHERE n < ?1)
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT lower(hex(randomblob(16))), ?2, 'Zoe', 'image/jpeg', 1 FROM seq`,
  ).bind(photos, eventId).run();
}

export const planOf = (id: number) => env.DB.prepare("SELECT plan FROM events WHERE id = ?").bind(id).first<string>("plan");
export const photosOf = (id: number) => env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(id).first<number>("n");
export const creditsOf = async (email: string) => (await env.DB.prepare("SELECT stripe_session_id, plan, event_id FROM pack_credits WHERE buyer_email = ? ORDER BY id").bind(email).all()).results;

export const post = (path: string, cookie: string, form: Record<string, string> = {}) =>
  exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams(form) });
export const pageText = async (path: string, cookie: string, country = "US") => (await exports.default.fetch(new Request(`${ORIGIN}${path}`, { headers: { cookie }, cf: { country } as never }))).text();

type Metadata = Record<string, string>;
type Session = { id: string; amount_total: number; currency: string; payment_status: string; payment_intent: string; metadata: Metadata };
type Paid = { amount?: number; currency?: string; metadata?: Metadata };

export function eventSession(name: string, eventId: number, { amount = 1900, currency = "usd", metadata = {} }: Paid = {}): Session {
  return { id: `cs_${name}`, amount_total: amount, currency, payment_status: "paid", payment_intent: `pi_${name}`, metadata: { site: OUR_SITE, kind: "photo_event", event_id: String(eventId), ...metadata } };
}

export function packSession(name: string, email: string, { amount = 5415, currency = "usd", metadata = {} }: Paid = {}): Session {
  return { id: `cs_${name}`, amount_total: amount, currency, payment_status: "paid", payment_intent: `pi_${name}`, metadata: { site: OUR_SITE, kind: "event_pack", host_email: email, events: "5", ...metadata } };
}

export function checkoutDone(session: object, type = "checkout.session.completed"): string {
  return JSON.stringify({ type, data: { object: session } });
}

export function chargeRefunded(name: string, { isFull = true, metadata = { site: OUR_SITE } }: { isFull?: boolean; metadata?: Metadata } = {}): string {
  return JSON.stringify({ type: "charge.refunded", data: { object: { id: `ch_${name}`, object: "charge", payment_intent: `pi_${name}`, refunded: isFull, metadata } } });
}

export function disputeClosed(name: string, status = "lost"): string {
  return JSON.stringify({ type: "charge.dispute.closed", data: { object: { id: `du_${name}`, object: "dispute", payment_intent: `pi_${name}`, status, metadata: {} } } });
}

export async function stripeSignature(body: string, secret = "whsec_test_stub", timestamp = Math.floor(Date.now() / 1000)): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  return `t=${timestamp},v1=${Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export async function sendWebhook(body: string): Promise<number> {
  const headers = { "stripe-signature": await stripeSignature(body) };
  return (await exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers, body })).status;
}

export type StripeCall = { method: string; path: string; sent: Record<string, string> };
type Answers = { sessions?: Session[]; refund?: () => Response; lookup?: () => Response | Promise<Response>; email?: () => Response };

export function stubStripe({ sessions = [], refund = () => Response.json({ id: "re_1" }), lookup, email = () => Response.json({ id: "email" }) }: Answers = {}): StripeCall[] {
  const calls: StripeCall[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname !== "api.stripe.com") return email();
    const method = init?.method ?? "GET";
    calls.push({ method, path: url.pathname, sent: Object.fromEntries(new URLSearchParams(method === "GET" ? url.search : String(init?.body ?? ""))) });
    if (url.pathname === "/v1/refunds") return refund();
    if (method === "POST") return Response.json({ id: "cs_new", url: "https://checkout.stripe.com/c/pay/cs_new" });
    if (lookup) return lookup();
    return Response.json({ data: sessions.filter((session) => session.payment_intent === url.searchParams.get("payment_intent")) });
  });
  return calls;
}

export const refundsIn = (calls: StripeCall[]) => calls.filter(({ path }) => path === "/v1/refunds");

export type Mail = { to: string; subject: string; text: string; html: string };

export function mailsTo(address: string): Mail[] {
  const sent = vi.mocked(globalThis.fetch).mock.calls.filter(([url]) => new URL(String(url)).hostname === "api.resend.com");
  return sent.map(([, init]) => JSON.parse(String(init?.body)) as Mail).filter(({ to }) => to === address);
}

export function quiet() {
  const mute = (level: "log" | "warn" | "error") => vi.spyOn(console, level).mockImplementation(() => {});
  return { log: mute("log"), warn: mute("warn"), error: mute("error") };
}
