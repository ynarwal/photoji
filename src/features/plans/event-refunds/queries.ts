import { DAY_MS } from "../../../core/event";
import { REFUND_DAYS } from "../prices";

export type RefundablePayment = { sessionId: string; paymentIntent: string };

export function refundCutoff(now: number): number {
  return now - REFUND_DAYS * DAY_MS;
}

export function refundDaysLeft(paidAt: number, now: number): number {
  return Math.ceil((paidAt - refundCutoff(now)) / DAY_MS);
}

// The payment that upgraded event ?1, while it can still be given back. ?2 is the refund cutoff.
export const REFUNDABLE_PAYMENT_SQL = `FROM payments JOIN payment_refunds USING (stripe_session_id) JOIN events ON events.id = payments.event_id
  WHERE payments.event_id = ?1 AND payments.applied = 1 AND payments.plan = events.plan
    AND payment_refunds.payment_intent IS NOT NULL AND payment_refunds.refunded_at IS NULL AND payments.created_at > ?2
  ORDER BY payments.created_at DESC LIMIT 1`;

export async function findRefundablePayment(env: Env, eventId: number, now: number): Promise<RefundablePayment | null> {
  const row = await env.DB.prepare(`SELECT payments.stripe_session_id, payment_refunds.payment_intent ${REFUNDABLE_PAYMENT_SQL}`).bind(eventId, refundCutoff(now)).first();
  if (!row) return null;
  const { stripe_session_id: sessionId, payment_intent: paymentIntent } = row;
  if (typeof sessionId !== "string" || typeof paymentIntent !== "string") throw new Error("A payment to refund has a column of the wrong type");
  return { sessionId, paymentIntent };
}
