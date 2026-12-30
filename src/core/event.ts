import { EXTENSION_DAYS, FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "./kept-days";

export type EventRow = { id: number; host_email: string; name: string; event_date: string; end_date: string | null; share_token: string; expires_at: number; site_id: number | null; site_origin: string | null };

type RetiredPaidPlan = "guests_25" | "guests_50" | "guests_100" | "guests_250" | "guests_500";
export type Plan = "before_pricing" | "free" | "paid" | "studio" | RetiredPaidPlan;

// The slideshow and the host controls (approval, a password or invite-only, and the surprise reveal)
// come with a paid plan. Events made before pricing keep them.
export function hasPaidFeatures(plan: Plan): boolean {
  return plan !== "free";
}

export function paidPlanOnly(): Response {
  return new Response("Approval, the AI photo check, a password, invite-only and the surprise reveal come with a paid plan.", { status: 403, headers: { "content-type": "text/plain" } });
}

export const DAY_MS = 24 * 60 * 60 * 1000;
const KEPT_AFTER_DATE_DAYS = 30;

// Rows created by code from before the expiry migration have no expires_at, and are kept this long after creation.
export const FALLBACK_LIFETIME_MS = 90 * DAY_MS;
const EXPIRES_AT_SQL = `COALESCE(expires_at, created_at + ${FALLBACK_LIFETIME_MS})`;

// A date over two years after creation doesn't count, so a mistyped year can't keep an event for good.
const IS_DATE_COUNTED_SQL = "event_date <= date(created_at / 1000, 'unixepoch', '+2 years')";

// The soonest the nightly job lets an event expire because of its date, for events made before their date counted.
export const KEPT_FOR_DATE_SQL = `(CASE WHEN ${IS_DATE_COUNTED_SQL} THEN strftime('%s', event_date) * 1000 + ${KEPT_AFTER_DATE_DAYS * DAY_MS} ELSE 0 END)`;

export const LAST_DAY_SQL = `COALESCE(counted_last_day, CASE WHEN ${IS_DATE_COUNTED_SQL} THEN strftime('%s', COALESCE(end_date, event_date)) * 1000 ELSE 0 END)`;

// Events made before pricing were never paid for, so a new date keeps them as long as a free event.
const UNPAID_PLANS: readonly Plan[] = ["free", "before_pricing"];

export function isPaidFor(plan: Plan): boolean {
  return !UNPAID_PLANS.includes(plan);
}

export function keptDays(plan: Plan): number {
  return isPaidFor(plan) ? PAID_KEPT_DAYS : FREE_KEPT_DAYS;
}

function keptMsSql(plan: string): string {
  const unpaidPlans = UNPAID_PLANS.map((unpaid) => `'${unpaid}'`).join(", ");
  return `CASE WHEN ${plan} IN (${unpaidPlans}) THEN ${FREE_KEPT_DAYS * DAY_MS} ELSE ${PAID_KEPT_DAYS * DAY_MS} END`;
}

// When an event should expire: its plan's days after its last day, or after it was created if that is later, and never earlier than it already does.
// `plan` is SQL: the column, or the parameter holding the plan an upgrade moves to.
export function keptUntilSql(plan: string): string {
  return `MAX(${EXPIRES_AT_SQL}, MAX(created_at, ${LAST_DAY_SQL}) + ${keptMsSql(plan)})`;
}

// True in SQL when that rule moves the expiry, so the warnings have to go out again before the new one.
export function expiryMovesSql(plan: string): string {
  return `${keptUntilSql(plan)} > ${EXPIRES_AT_SQL}`;
}

const MOST_KEPT_AFTER_PLAN_SQL = `works_until + ${PAID_KEPT_DAYS * DAY_MS}`;

// When an event should expire once its host changes its dates: by the same rule, earlier or later. It is never brought forward to less than its plan's days from `now`.
export function expiryForNewDatesSql(now: string): string {
  const keptMs = keptMsSql("plan");
  const usualExpiry = `MAX(created_at, ${LAST_DAY_SQL}) + ${keptMs} + extended * ${EXTENSION_DAYS * DAY_MS}`;
  const newExpiry = `MAX(${usualExpiry}, MIN(${EXPIRES_AT_SQL}, ${now} + ${keptMs}))`;
  const isStudioOver = `plan = 'studio' AND works_until <= ${now}`;
  return `CASE WHEN ${isStudioOver} AND why_ended = 'refunded' THEN ${EXPIRES_AT_SQL} WHEN ${isStudioOver} THEN MIN(${newExpiry}, ${MOST_KEPT_AFTER_PLAN_SQL}) ELSE ${newExpiry} END`;
}

export function freeAgainExpirySql(now: string): string {
  return `MIN(${EXPIRES_AT_SQL}, MAX(${now}, ${LAST_DAY_SQL}) + ${FREE_KEPT_DAYS * DAY_MS})`;
}

export function freeAgainMovesSql(now: string): string {
  return `${freeAgainExpirySql(now)} < ${EXPIRES_AT_SQL}`;
}

export function studioExpirySql(now: string): string {
  const usualExpiry = `MAX(created_at, ${LAST_DAY_SQL}) + ${PAID_KEPT_DAYS * DAY_MS}`;
  const afterRefund = freeAgainExpirySql(now);
  const afterEnd = `MAX(${usualExpiry}, works_until + ${FREE_KEPT_DAYS * DAY_MS})`;
  return `CASE WHEN works_until > ${now} THEN ${keptUntilSql("'studio'")} ELSE MIN(CASE WHEN why_ended = 'refunded' THEN ${afterRefund} ELSE ${afterEnd} END, ${MOST_KEPT_AFTER_PLAN_SQL}) END`;
}

export const EVENT_STUDIO_UNTIL = "(SELECT works_until FROM studios WHERE studios.id = events.studio_id) AS studio_until";

export type StudioColumns = { plan: Plan; studio_until: number | null };

export function isStudioOver({ plan, studio_until }: StudioColumns, now = Date.now()): boolean {
  return plan === "studio" && (studio_until === null || studio_until <= now);
}

// Hosts extend a paid event once. An event made before pricing keeps that too. A studio extends as often as it likes while its plan runs.
export function canExtend(event: StudioColumns & { extended: number }): boolean {
  if (event.plan === "studio") return !isStudioOver(event);
  return hasPaidFeatures(event.plan) && event.extended === 0;
}

export const EVENT_LIVE = `${EXPIRES_AT_SQL} > ?`;

// Null for main-site events. `events` is the events table's name or alias in the query.
export function eventSiteOrigin(events: string): string {
  return `(SELECT 'https://' || site_hostnames.hostname FROM site_hostnames WHERE site_hostnames.site_id = ${events}.site_id AND site_hostnames.is_primary = 1) AS site_origin`;
}

export const EVENT_SITE_ORIGIN = eventSiteOrigin("events");

// The live theme's JSON on a paid company event, else NULL.
export function eventSiteTheme(events: string): string {
  return `CASE WHEN ${events}.plan = 'free' OR ${events}.site_id IS NULL THEN NULL ELSE (SELECT theme FROM site_themes WHERE site_themes.site_id = ${events}.site_id ORDER BY version DESC LIMIT 1) END AS site_theme`;
}

export const EVENT_SITE_THEME = eventSiteTheme("events");

// The saved brand of a personal event's photographer as JSON, else NULL. A company event never has one.
export function eventBrand(events: string): string {
  return `CASE WHEN ${events}.site_id IS NULL THEN (SELECT json_object('name', name, 'colour', colour, 'website', website, 'logo', logo, 'card', card) FROM photographer_brands WHERE photographer_brands.email = ${events}.host_email) END AS brand`;
}

export const EVENT_BRAND = eventBrand("events");

export const EVENT_COLUMNS = `id, host_email, name, event_date, end_date, share_token, ${EXPIRES_AT_SQL} AS expires_at, site_id, ${EVENT_SITE_ORIGIN}`;

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

export function getCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return null;
}

export function newShareToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

export const INVITE_COOKIE = "invite";
export const GUEST_COOKIE = "guest_name";
export const GUEST_NAME_MAX = 100;
export const GUEST_COOKIE_TTL_S = 365 * 24 * 60 * 60;
const GUEST_ID_PATTERN = /^[0-9a-f-]{36}$/;

export function guestName(request: Request): string | null {
  const raw = getCookie(request, GUEST_COOKIE);
  if (!raw) return null;
  try {
    return decodeURIComponent(raw).trim() || null;
  } catch {
    return null;
  }
}

// Safari keeps a name the page saved for 7 days, and one the server sent for the whole year. The page still has to change it, so it isn't HttpOnly.
export function guestNameSetCookie(name: string): string {
  return `${GUEST_COOKIE}=${encodeURIComponent(name)}; Path=/; Max-Age=${GUEST_COOKIE_TTL_S}; Secure; SameSite=Lax`;
}

// Sends back the name the page saved, so it lasts. Not for slow requests: the guest may have changed their name since.
export function keepGuestName(request: Request, response: Response): Response {
  const name = guestName(request);
  if (name && name.length <= GUEST_NAME_MAX) response.headers.append("set-cookie", guestNameSetCookie(name));
  return response;
}

export function guestIdCookie(token: string): string {
  return `guest_id_${token}`;
}

export type GuestIdCookie = { id: string; signature: string | null };

// The cookie is "id.signature", or a bare id given out before ids were signed. See src/core/guest-id.ts.
export function readGuestIdCookie(request: Request, token: string): GuestIdCookie | null {
  const [id, signature, ...rest] = (getCookie(request, guestIdCookie(token)) ?? "").split(".");
  const isWellFormed = id !== undefined && GUEST_ID_PATTERN.test(id) && rest.length === 0;
  return isWellFormed ? { id, signature: signature ?? null } : null;
}

// Who the visitor says they are, unchecked. Enough to show a guest their own photos; anything that counts a guest uses signedGuestId.
export function guestId(request: Request, token: string): string | null {
  return readGuestIdCookie(request, token)?.id ?? null;
}

function eventGuestIdCookie(eventId: number): string {
  return `guest_event_${eventId}`;
}

// The same guest id kept under the event, so a guest is still the same guest after the host makes a new link.
export function eventGuestId(request: Request, eventId: number): string | null {
  const raw = getCookie(request, eventGuestIdCookie(eventId));
  return raw && GUEST_ID_PATTERN.test(raw) ? raw : null;
}

export function eventGuestIdSetCookie(eventId: number, id: string): string {
  return `${eventGuestIdCookie(eventId)}=${id}; Path=/e; Max-Age=${GUEST_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=Lax`;
}

export const PASSWORD_MIN = 4;
export const PASSWORD_MAX = 200;
export const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const PASSWORD_ITERATIONS = 100000;

export async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: PASSWORD_ITERATIONS },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

// Which of likes and comments the host has left on.
export type Reactions = { likes: boolean; comments: boolean };

export function reactionsOf(event: { likes_enabled: number; comments_enabled: number }): Reactions {
  return { likes: event.likes_enabled === 1, comments: event.comments_enabled === 1 };
}
