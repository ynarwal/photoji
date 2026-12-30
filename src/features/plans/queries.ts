import { DAY_MS, EVENT_SITE_ORIGIN, expiryMovesSql, keptUntilSql, freeAgainExpirySql, freeAgainMovesSql, type EventRow, type Plan } from "../../core/event";
import type { PackPurchase, Payment } from "./stripe";
import { settleStudioEvents } from "../expiry";
import { parsePlan } from "./plan";
import { REFUND_NOTICE_DAYS } from "./prices";

// planBefore is the event's plan when Stripe first sent this payment, or null when the event was already gone.
// isApplied is null once the event and its payment row are deleted.
// isGivenBack is true once the payment has been refunded.
export type RecordedPayment = { planBefore: Plan | null; isApplied: boolean | null; isGivenBack: boolean };

// Marks an event paid and keeps it as long as a paid event. The condition is SQL that must also hold, where ?1 is the event and ?2 what paid for it.
function upgradeStatement(env: Env, eventId: number, paidWith: string | number, condition: string): D1PreparedStatement {
  return env.DB.prepare(
    `UPDATE events SET plan = 'paid',
      expires_at = ${keptUntilSql("'paid'")},
      warned_60_at = CASE WHEN ${expiryMovesSql("'paid'")} THEN NULL ELSE warned_60_at END,
      warned_80_at = CASE WHEN ${expiryMovesSql("'paid'")} THEN NULL ELSE warned_80_at END
      WHERE id = ?1 AND plan IN ('free', 'studio') AND ${condition}`,
  ).bind(eventId, paidWith);
}

const IS_UNREFUNDED_PAYMENT = `EXISTS (SELECT 1 FROM payments JOIN payment_refunds USING (stripe_session_id)
  WHERE stripe_session_id = ?2 AND applied = 1 AND refunded_at IS NULL)`;

// Records the payment and upgrades the event. A repeated or late webhook changes nothing but its own payment row.
export async function upgradeEvent(env: Env, { sessionId, paymentIntent, eventId, amount, currency }: Payment): Promise<RecordedPayment> {
  const now = Date.now();
  const results = await env.DB.batch<Record<string, unknown>>([
    ...settleStudioEvents(env, now),
    env.DB.prepare(
      `INSERT OR IGNORE INTO payment_refunds (stripe_session_id, payment_intent, plan_before, expires_before)
        VALUES (?1, ?2, (SELECT plan FROM events WHERE id = ?3), (SELECT expires_at FROM events WHERE id = ?3 AND plan = 'studio'))`,
    ).bind(sessionId, paymentIntent, eventId),
    env.DB.prepare(
      `INSERT OR IGNORE INTO payments (stripe_session_id, event_id, plan, amount, currency, applied, created_at)
        SELECT ?1, id, 'paid', ?2, ?3, (plan = 'free' OR plan = 'studio' AND NOT EXISTS (SELECT 1 FROM studios WHERE studios.id = events.studio_id AND works_until > ?4))
          AND NOT EXISTS (SELECT 1 FROM payment_refunds WHERE stripe_session_id = ?1 AND refunded_at IS NOT NULL), ?4 FROM events WHERE id = ?5`,
    ).bind(sessionId, amount, currency, now, eventId),
    upgradeStatement(env, eventId, sessionId, IS_UNREFUNDED_PAYMENT),
    env.DB.prepare(
      `SELECT plan_before, COALESCE(returned_at, refunded_at) AS given_back_at, (SELECT applied FROM payments WHERE payments.stripe_session_id = payment_refunds.stripe_session_id) AS applied
        FROM payment_refunds WHERE stripe_session_id = ?`,
    ).bind(sessionId),
  ]);
  const row = results.at(-1)?.results[0];
  return {
    planBefore: parsePlan(row?.plan_before),
    isApplied: typeof row?.applied === "number" ? row.applied === 1 : null,
    isGivenBack: typeof row?.given_back_at === "number",
  };
}

export async function recordReturn(env: Env, sessionId: string, cents: number): Promise<void> {
  await env.DB.prepare("UPDATE payment_refunds SET returned_cents = ?2, returned_at = ?3 WHERE stripe_session_id = ?1 AND returned_at IS NULL").bind(sessionId, cents, Date.now()).run();
}

export const REFUND_NOTICE_MS = REFUND_NOTICE_DAYS * DAY_MS;

export type RefundedEvent = Pick<EventRow, "id" | "name" | "expires_at" | "site_id" | "site_origin"> & { isCovered: boolean };

function parseRefundedEvent(row: Record<string, unknown>): RefundedEvent {
  const { id, name, expires_at, site_id, site_origin } = row;
  const hasTypes = typeof id === "number" && typeof name === "string" && typeof expires_at === "number";
  if (!hasTypes) throw new Error("A refunded event has a column of the wrong type");
  return { id, name, expires_at, site_id: typeof site_id === "number" ? site_id : null, site_origin: typeof site_origin === "string" ? site_origin : null, isCovered: row.is_covered === 1 };
}

// plan-kept means the event has since moved off the plan this payment bought, so the owner decides what it keeps.
// nothing-to-undo means the refund was seen before, the payment never moved the plan, or the event is gone.
export type RefundedPayment = { sessionId: string; eventId: number | null } & (
  | { outcome: "free-again" | "studio-again"; from: Plan; event: RefundedEvent }
  | { outcome: "moved-back"; from: Plan; to: Plan }
  | { outcome: "plan-kept"; bought: Plan; eventPlan: Plan }
  | { outcome: "nothing-to-undo" }
);

// Marks an event payment refunded in full and moves its event back to the plan it had before, once. Returns null when the payment wasn't for an event.
// The event keeps its settings and every photo. Back on free, it expires by freeAgainExpirySql.
// Back on an ended Studio plan it gets the date it had, a week from now at the soonest, and freeAgainExpirySql at the latest once photos were added.
export async function refundEventPayment(env: Env, paymentIntent: string): Promise<RefundedPayment | null> {
  const now = Date.now();
  const [found, moved] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT payment_refunds.stripe_session_id, payment_refunds.plan_before, payment_refunds.refunded_at, payments.event_id, payments.plan, payments.applied, events.plan AS event_plan
        FROM payment_refunds LEFT JOIN payments USING (stripe_session_id) LEFT JOIN events ON events.id = payments.event_id
        WHERE payment_refunds.payment_intent = ?`,
    ).bind(paymentIntent),
    env.DB.prepare(
      `UPDATE events SET plan = refund.plan_before,
          expires_at = CASE WHEN refund.plan_before = 'free' THEN ${freeAgainExpirySql("?2")}
            WHEN refund.is_over THEN MIN(expires_at, MAX(refund.expires_before, ?2 + ?3), CASE WHEN refund.has_new_photos THEN ${freeAgainExpirySql("?2")} ELSE expires_at END)
            ELSE expires_at END,
          warned_60_at = CASE WHEN refund.is_over OR refund.plan_before = 'free' AND ${freeAgainMovesSql("?2")} THEN NULL ELSE warned_60_at END,
          warned_80_at = CASE WHEN refund.is_over OR refund.plan_before = 'free' AND ${freeAgainMovesSql("?2")} THEN NULL ELSE warned_80_at END
        FROM (SELECT payments.event_id, payments.plan AS bought, payment_refunds.plan_before, payment_refunds.expires_before,
            payment_refunds.plan_before = 'studio' AND NOT EXISTS (SELECT 1 FROM events AS bought JOIN studios ON studios.id = bought.studio_id WHERE bought.id = payments.event_id AND works_until > ?2) AS is_over,
            EXISTS (SELECT 1 FROM photos WHERE photos.event_id = payments.event_id AND photos.created_at >= payments.created_at) AS has_new_photos
          FROM payments JOIN payment_refunds USING (stripe_session_id)
          WHERE payment_refunds.payment_intent = ?1 AND payment_refunds.refunded_at IS NULL AND payment_refunds.plan_before IS NOT NULL AND payments.applied = 1) AS refund
        WHERE events.id = refund.event_id AND events.plan = refund.bought
        RETURNING id, name, expires_at, site_id, ${EVENT_SITE_ORIGIN}, EXISTS (SELECT 1 FROM studios WHERE studios.id = events.studio_id AND works_until > ?2) AS is_covered`,
    ).bind(paymentIntent, now, REFUND_NOTICE_MS),
    env.DB.prepare("UPDATE payment_refunds SET refunded_at = ?2 WHERE payment_intent = ?1 AND refunded_at IS NULL").bind(paymentIntent, now),
  ]);
  const row = found?.results[0];
  if (!row) return null;
  const payment = { sessionId: String(row.stripe_session_id), eventId: typeof row.event_id === "number" ? row.event_id : null };
  const bought = parsePlan(row.plan);
  const eventPlan = parsePlan(row.event_plan);
  const planBefore = parsePlan(row.plan_before);
  const movedEvent = moved?.results[0];
  if (movedEvent && bought && planBefore === "studio") return { ...payment, outcome: "studio-again", from: bought, event: parseRefundedEvent(movedEvent) };
  if (movedEvent && bought && planBefore === "free") return { ...payment, outcome: "free-again", from: bought, event: parseRefundedEvent(movedEvent) };
  if (movedEvent && bought && planBefore) return { ...payment, outcome: "moved-back", from: bought, to: planBefore };
  const isFirstRefundOfAppliedPayment = row.refunded_at === null && row.applied === 1 && row.plan_before !== null;
  if (isFirstRefundOfAppliedPayment && bought && eventPlan) return { ...payment, outcome: "plan-kept", bought, eventPlan };
  return { ...payment, outcome: "nothing-to-undo" };
}

export async function refundEarly(env: Env, sessionId: string, paymentIntent: string): Promise<RefundedPayment | null> {
  await env.DB.prepare(
    `INSERT INTO payment_refunds (stripe_session_id, payment_intent, refunded_at) VALUES (?1, ?2, ?3)
      ON CONFLICT (stripe_session_id) DO UPDATE SET payment_intent = COALESCE(payment_intent, excluded.payment_intent)`,
  ).bind(sessionId, paymentIntent, Date.now()).run();
  return refundEventPayment(env, paymentIntent);
}

// Credits are added only while no refund is recorded, so a late repeat of a refunded purchase adds nothing back.
function recordCreditPayment(env: Env, sessionId: string, paymentIntent: string | null): D1PreparedStatement {
  return env.DB.prepare("INSERT OR IGNORE INTO credit_payments (stripe_session_id, payment_intent) VALUES (?1, ?2)").bind(sessionId, paymentIntent);
}

// Adds a pack's credits to the host who paid. Stripe can send the same purchase twice, and the second adds nothing.
export async function addPackCredits(env: Env, { sessionId, paymentIntent, hostEmail, events }: PackPurchase): Promise<void> {
  const numbers = Array.from({ length: events }, (_, i) => i + 1);
  await env.DB.batch([
    recordCreditPayment(env, sessionId, paymentIntent),
    env.DB.prepare(
      `INSERT OR IGNORE INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at)
        SELECT ?1, value, ?2, 'paid', ?3 FROM json_each(?4) WHERE NOT EXISTS (SELECT 1 FROM credit_payments WHERE stripe_session_id = ?1 AND refunded_at IS NOT NULL)`,
    ).bind(sessionId, hostEmail, Date.now(), JSON.stringify(numbers)),
  ]);
}

export async function findCreditSession(env: Env, paymentIntent: string): Promise<string | null> {
  const sessionId: unknown = await env.DB.prepare("SELECT stripe_session_id FROM credit_payments WHERE payment_intent = ?").bind(paymentIntent).first("stripe_session_id");
  return typeof sessionId === "string" ? sessionId : null;
}

// Marks the payment refunded and removes its unused credits, returning how many. Spent credits and their events stay as they are.
export async function refundCredits(env: Env, sessionId: string, paymentIntent: string): Promise<number> {
  const [, removed] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO credit_payments (stripe_session_id, payment_intent, refunded_at) VALUES (?1, ?2, ?3)
        ON CONFLICT (stripe_session_id) DO UPDATE SET refunded_at = COALESCE(refunded_at, excluded.refunded_at), payment_intent = COALESCE(payment_intent, excluded.payment_intent)`,
    ).bind(sessionId, paymentIntent, Date.now()),
    env.DB.prepare("DELETE FROM pack_credits WHERE stripe_session_id = ? AND used_at IS NULL").bind(sessionId),
  ]);
  return removed?.meta.changes ?? 0;
}

// arrived counts the events added by the purchase the host is coming back from, 0 until its webhook comes.
export type PackCredits = { total: number; left: number; arrived: number };

export function packCreditsStatement(env: Env, tokenHash: string, boughtSession: string | null = null): D1PreparedStatement {
  return env.DB.prepare(
    `SELECT COUNT(*) AS total, COUNT(*) - COUNT(used_at) AS unused, COUNT(CASE WHEN stripe_session_id = ?2 THEN 1 END) AS arrived
      FROM pack_credits WHERE buyer_email = (SELECT email FROM sessions WHERE token_hash = ?1 AND expires_at > ?3)`,
  ).bind(tokenHash, boughtSession, Date.now());
}

export function packCredits(result: D1Result): PackCredits {
  const { total, unused, arrived } = Object(result.results[0]);
  return { total: Number(total), left: Number(unused), arrived: Number(arrived) };
}

export async function findPackCredits(env: Env, tokenHash: string, boughtSession: string | null = null): Promise<PackCredits> {
  return packCredits(await packCreditsStatement(env, tokenHash, boughtSession).all());
}

export function spendCreditOnEventJustInserted(env: Env, hostEmail: string): D1PreparedStatement {
  return env.DB.prepare(
    "UPDATE pack_credits SET used_at = ?1, event_id = last_insert_rowid() WHERE id = (SELECT id FROM pack_credits WHERE buyer_email = ?2 AND used_at IS NULL ORDER BY id LIMIT 1)",
  ).bind(Date.now(), hostEmail);
}

// Claims the host's oldest credit and upgrades the event with it in one transaction, so a credit is never spent
// without an upgrade. Once the event is paid for nothing is claimed, so a second tap can't spend another.
export async function spendPackCredit(env: Env, eventId: number, hostEmail: string): Promise<"used-pack" | "none-left"> {
  const usedAt = Date.now();
  const settle = settleStudioEvents(env, usedAt);
  const results = await env.DB.batch([
    ...settle,
    env.DB.prepare(
      `UPDATE pack_credits SET event_id = ?1, used_at = ?2
        WHERE id = (SELECT id FROM pack_credits WHERE buyer_email = ?3 AND used_at IS NULL ORDER BY id LIMIT 1)
          AND EXISTS (SELECT 1 FROM events WHERE id = ?1 AND (plan = 'free' OR plan = 'studio' AND NOT EXISTS (SELECT 1 FROM studios WHERE studios.id = events.studio_id AND works_until > ?2)))`,
    ).bind(eventId, usedAt, hostEmail),
    upgradeStatement(env, eventId, usedAt, "EXISTS (SELECT 1 FROM pack_credits WHERE event_id = ?1 AND used_at = ?2)"),
  ]);
  return (results[settle.length]?.meta.changes ?? 0) > 0 ? "used-pack" : "none-left";
}
