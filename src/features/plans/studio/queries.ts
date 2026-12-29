import { DAY_MS, expiryMovesSql, keptUntilSql } from "../../../core/event";
import { settleStudioEvents } from "../../expiry";
import { REFUND_DAYS } from "../prices";
import type { OpenedCheckout } from "../stripe";
import type { Change, MonthlyPayment, Studio, WhyEnded } from "./state";

type Row = Record<string, unknown>;

function numberIn(row: Row, column: string): number {
  const value = row[column];
  if (typeof value !== "number") throw new Error(`A studio row has no number in ${column}`);
  return value;
}

function textIn(row: Row, column: string): string {
  const value = row[column];
  if (typeof value !== "string") throw new Error(`A studio row has no text in ${column}`);
  return value;
}

const WHY_ENDED: readonly WhyEnded[] = ["cancelled", "unpaid", "refunded"];

function parseStudio(row: Row): Studio {
  const studio = { id: numberIn(row, "id"), email: textIn(row, "email"), version: numberIn(row, "version") };
  const { state } = row;
  if (state === "none") return { ...studio, state };
  const plan = {
    ...studio,
    customerId: textIn(row, "customer_id"),
    subscriptionId: textIn(row, "subscription_id"),
    paidUntil: numberIn(row, "paid_until"),
    worksUntil: numberIn(row, "works_until"),
  };
  if (state === "active" || state === "ending" || state === "late") return { ...plan, state };
  const whyEnded = WHY_ENDED.find((why) => why === row.why_ended);
  const hasEnded = state === "stopping" || state === "ended";
  if (!hasEnded || !whyEnded) throw new Error(`Studio ${studio.id} has a state this version can't read`);
  return { ...plan, state, whyEnded };
}

export async function findStudio(env: Env, id: number): Promise<Studio | null> {
  const row = await env.DB.prepare("SELECT id, email, version, state, customer_id, subscription_id, paid_until, works_until, why_ended FROM studios WHERE id = ?").bind(id).first();
  return row ? parseStudio(row) : null;
}

export async function findStudioOf(env: Env, email: string): Promise<Studio | null> {
  const row = await env.DB.prepare("SELECT id, email, version, state, customer_id, subscription_id, paid_until, works_until, why_ended FROM studios WHERE email = ?").bind(email).first();
  return row ? parseStudio(row) : null;
}

export async function hasSubscription(env: Env, email: string): Promise<boolean> {
  return (await env.DB.prepare("SELECT 1 AS found FROM studios WHERE email = ? AND subscription_id IS NOT NULL").bind(email).first()) !== null;
}

export async function findStudioWith(env: Env, subscriptionId: string): Promise<number | null> {
  const row = await env.DB.prepare("SELECT id FROM studios WHERE subscription_id = ?").bind(subscriptionId).first();
  return row ? numberIn(row, "id") : null;
}

export async function studioIdFor(env: Env, email: string): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO studios (email) VALUES (?1) ON CONFLICT (email) DO UPDATE SET email = excluded.email RETURNING id").bind(email).first();
  return numberIn(row ?? {}, "id");
}

export function moveFreeEvents(env: Env, now: number): D1PreparedStatement {
  return env.DB.prepare(
    `UPDATE events SET plan = 'studio', studio_id = studios.id,
      photo_bytes = (SELECT COALESCE(SUM(original_bytes), 0) FROM photos WHERE event_id = events.id),
      copy_bytes = (SELECT COALESCE(SUM(copy_bytes), 0) FROM photos WHERE event_id = events.id),
      expires_at = ${keptUntilSql("'studio'")},
      warned_60_at = CASE WHEN ${expiryMovesSql("'studio'")} THEN NULL ELSE warned_60_at END,
      warned_80_at = CASE WHEN ${expiryMovesSql("'studio'")} THEN NULL ELSE warned_80_at END
      FROM studios WHERE studios.email = events.host_email AND events.site_id IS NULL AND events.plan = 'free' AND studios.works_until > ?1`,
  ).bind(now);
}

type NewPayment = MonthlyPayment & { isRefunded: boolean };

export async function saveStudio(env: Env, studio: Studio, { next, checkAt, emailUntil }: Change, payment: NewPayment | null, now: number): Promise<boolean> {
  const whyEnded = "whyEnded" in next ? next.whyEnded : null;
  const keepsEmail = emailUntil === "keep";
  const [saved] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE studios SET version = version + 1, state = ?3, customer_id = ?4, subscription_id = ?5, paid_until = ?6, works_until = ?7, check_at = ?9,
          end_applied = CASE WHEN ?8 = 'refunded' AND why_ended IS NOT 'refunded' THEN 0 ELSE end_applied END, why_ended = ?8,
          email_until = CASE WHEN ?10 THEN email_until ELSE ?11 END
        WHERE id = ?1 AND version = ?2`,
    ).bind(studio.id, studio.version, next.state, next.customerId, next.subscriptionId, next.paidUntil, next.worksUntil, whyEnded, checkAt, keepsEmail ? 1 : 0, keepsEmail ? null : emailUntil),
    ...(isNewSubscription(studio, next.subscriptionId) ? [closeCheckout(env, studio.id, next.subscriptionId)] : []),
    ...(payment ? [recordPayment(env, studio.id, next.subscriptionId, payment, now)] : []),
    moveFreeEvents(env, now),
    ...settleStudioEvents(env, now),
  ]);
  return saved?.meta.changes === 1;
}

function isNewSubscription(studio: Studio, subscriptionId: string): boolean {
  return studio.state === "none" || studio.subscriptionId !== subscriptionId;
}

function closeCheckout(env: Env, studioId: number, subscriptionId: string): D1PreparedStatement {
  return env.DB.prepare("DELETE FROM studio_checkouts WHERE studio_id = (SELECT id FROM studios WHERE id = ?1 AND subscription_id = ?2)").bind(studioId, subscriptionId);
}

function recordPayment(env: Env, studioId: number, subscriptionId: string, { paymentIntent, isFirst, paidAt, isRefunded }: NewPayment, now: number): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT OR IGNORE INTO studio_payments (payment_intent, studio_id, subscription_id, is_first, paid_at, taken_back_at)
      SELECT ?1, id, subscription_id, ?4, ?5, ?6 FROM studios WHERE id = ?2 AND subscription_id = ?3`,
  ).bind(paymentIntent, studioId, subscriptionId, isFirst ? 1 : 0, paidAt, isRefunded ? now : null);
}

export async function settleAll(env: Env, now: number): Promise<void> {
  await env.DB.batch([moveFreeEvents(env, now), ...settleStudioEvents(env, now)]);
}

export type PaymentHistory = { isKnown: boolean; isTakenBack: boolean };

export async function findPaymentHistory(env: Env, subscriptionId: string, paymentIntent: string | null): Promise<PaymentHistory> {
  const row = await env.DB.prepare(
    `SELECT EXISTS (SELECT 1 FROM studio_payments WHERE payment_intent = ?2) AS known,
      EXISTS (SELECT 1 FROM studio_payments WHERE subscription_id = ?1 AND taken_back_at IS NOT NULL) AS taken_back`,
  ).bind(subscriptionId, paymentIntent).first();
  return { isKnown: row?.known === 1, isTakenBack: row?.taken_back === 1 };
}

export type TakenBackPayment = { studioId: number; subscriptionId: string; endsPlan: boolean };

export async function takeBackPayment(env: Env, paymentIntent: string, by: "refund" | "dispute", now: number): Promise<TakenBackPayment | null> {
  const [, , found] = await env.DB.batch<Row>([
    env.DB.prepare(
      `UPDATE studio_payments SET taken_back_at = ?2
        WHERE payment_intent = ?1 AND taken_back_at IS NULL
          AND (?3 = 'dispute' OR paid_at = (SELECT MAX(paid_at) FROM studio_payments AS paid WHERE paid.subscription_id = studio_payments.subscription_id))`,
    ).bind(paymentIntent, now, by),
    env.DB.prepare(
      `UPDATE studios SET version = version + 1, works_until = MIN(works_until, ?2), check_at = ?2
        WHERE state IN ('active', 'ending', 'late') AND subscription_id = (SELECT subscription_id FROM studio_payments WHERE payment_intent = ?1 AND taken_back_at IS NOT NULL)`,
    ).bind(paymentIntent, now),
    env.DB.prepare("SELECT studio_id, subscription_id, taken_back_at FROM studio_payments WHERE payment_intent = ?").bind(paymentIntent),
  ]);
  const payment = found?.results[0];
  if (!payment) return null;
  return { studioId: numberIn(payment, "studio_id"), subscriptionId: textIn(payment, "subscription_id"), endsPlan: payment.taken_back_at !== null };
}

export type RefundableMonth = { paymentIntent: string; paidAt: number };

export async function findRefundableMonth(env: Env, email: string, now: number): Promise<RefundableMonth | null> {
  const row = await env.DB.prepare(
    `SELECT payment_intent, paid_at
      FROM studio_payments JOIN studios ON studios.id = studio_id AND studios.subscription_id = studio_payments.subscription_id
      WHERE studios.email = ?1 AND is_first = 1 AND paid_at > ?2
        AND NOT EXISTS (SELECT 1 FROM studio_payments AS refunded WHERE refunded.studio_id = studios.id AND refunded.taken_back_at IS NOT NULL)`,
  ).bind(email, now - REFUND_DAYS * DAY_MS).first();
  return row ? { paymentIntent: textIn(row, "payment_intent"), paidAt: numberIn(row, "paid_at") } : null;
}

export async function hadRefund(env: Env, email: string): Promise<boolean> {
  const row = await env.DB.prepare(
    "SELECT EXISTS (SELECT 1 FROM studio_payments JOIN studios ON studios.id = studio_id WHERE studios.email = ? AND taken_back_at IS NOT NULL) AS refunded",
  ).bind(email).first();
  return row?.refunded === 1;
}

export type StudioCheckout = { studioId: number; claim: string; closesAt: number; page: OpenedCheckout | null };

function parseCheckout(row: Row): StudioCheckout {
  const page = row.session_id === null ? null : { sessionId: textIn(row, "session_id"), url: textIn(row, "url") };
  return { studioId: numberIn(row, "studio_id"), claim: textIn(row, "claim"), closesAt: numberIn(row, "closes_at"), page };
}

export async function claimCheckout(env: Env, studioId: number, closesAt: number, checkAt: number): Promise<string | null> {
  const claim = crypto.randomUUID();
  const claimed = await env.DB.prepare(
    `INSERT INTO studio_checkouts (studio_id, claim, closes_at, check_at)
      SELECT id, ?2, ?3, ?4 FROM studios WHERE id = ?1 AND state IN ('none', 'ended') ON CONFLICT (studio_id) DO NOTHING`,
  ).bind(studioId, claim, closesAt, checkAt).run();
  return claimed.meta.changes === 1 ? claim : null;
}

export async function keepCheckoutPage(env: Env, claim: string, { sessionId, url }: OpenedCheckout): Promise<boolean> {
  const kept = await env.DB.prepare("UPDATE studio_checkouts SET session_id = ?2, url = ?3 WHERE claim = ?1").bind(claim, sessionId, url).run();
  return kept.meta.changes === 1;
}

export async function dropCheckout(env: Env, claim: string): Promise<void> {
  await env.DB.prepare("DELETE FROM studio_checkouts WHERE claim = ?").bind(claim).run();
}

export async function lookAtCheckoutAgain(env: Env, claim: string, checkAt: number): Promise<void> {
  await env.DB.prepare("UPDATE studio_checkouts SET check_at = ?2 WHERE claim = ?1").bind(claim, checkAt).run();
}

export async function findCheckoutOf(env: Env, studioId: number): Promise<StudioCheckout | null> {
  const row = await env.DB.prepare("SELECT studio_id, claim, closes_at, session_id, url FROM studio_checkouts WHERE studio_id = ?").bind(studioId).first();
  return row ? parseCheckout(row) : null;
}

const MOST_PER_RUN = 5;

export async function dueCheckouts(env: Env, now: number): Promise<StudioCheckout[]> {
  const due = await env.DB.prepare("SELECT studio_id, claim, closes_at, session_id, url FROM studio_checkouts WHERE check_at <= ?1 ORDER BY check_at LIMIT ?2").bind(now, MOST_PER_RUN).all();
  return due.results.map(parseCheckout);
}

export type DueStudio = { id: number; subscriptionId: string };

export async function dueStudios(env: Env, now: number): Promise<DueStudio[]> {
  const due = await env.DB.prepare("SELECT id, subscription_id FROM studios WHERE check_at <= ?1 AND subscription_id IS NOT NULL ORDER BY check_at LIMIT ?2").bind(now, MOST_PER_RUN).all();
  return due.results.map((row) => ({ id: numberIn(row, "id"), subscriptionId: textIn(row, "subscription_id") }));
}

export async function lookAtStudioAgain(env: Env, id: number, checkAt: number): Promise<void> {
  await env.DB.prepare("UPDATE studios SET check_at = ?2 WHERE id = ?1 AND check_at IS NOT NULL").bind(id, checkAt).run();
}

export type StudioEvent = { id: number; name: string; expires_at: number };

export async function findStudioEvents(env: Env, studioId: number, now: number): Promise<StudioEvent[]> {
  const events = await env.DB.prepare("SELECT id, name, expires_at FROM events WHERE studio_id = ?1 AND plan = 'studio' AND expires_at > ?2 ORDER BY expires_at, id").bind(studioId, now).all();
  return events.results.map((row) => ({ id: numberIn(row, "id"), name: textIn(row, "name"), expires_at: numberIn(row, "expires_at") }));
}

export async function untoldStudios(env: Env, now: number): Promise<number[]> {
  const untold = await env.DB.prepare("SELECT id FROM studios WHERE email_until > ?1 ORDER BY id LIMIT ?2").bind(now, MOST_PER_RUN).all();
  return untold.results.map((row) => numberIn(row, "id"));
}

export async function claimNews(env: Env, id: number, now: number): Promise<number | null> {
  const news = await env.DB.prepare("SELECT email_until FROM studios WHERE id = ?1 AND email_until > ?2").bind(id, now).first();
  if (!news) return null;
  const until = numberIn(news, "email_until");
  const claimed = await env.DB.prepare("UPDATE studios SET email_until = NULL WHERE id = ?1 AND email_until = ?2").bind(id, until).run();
  return claimed.meta.changes === 1 ? until : null;
}

export async function releaseNews(env: Env, id: number, until: number): Promise<void> {
  await env.DB.prepare("UPDATE studios SET email_until = ?2 WHERE id = ?1 AND email_until IS NULL").bind(id, until).run();
}
