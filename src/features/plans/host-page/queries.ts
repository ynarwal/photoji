import { freeAgainExpirySql } from "../../../core/event";
import type { PlanUse } from "../../../core/feature";
import { IS_PHOTO_SQL } from "../../../core/photos";
import { refundCutoff, refundDaysLeft, REFUNDABLE_PAYMENT_SQL } from "../event-refunds/queries";

export function planUseStatement(env: Env, eventId: number, hostEmail: string): D1PreparedStatement {
  const now = Date.now();
  return env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM photos WHERE event_id = ?1 AND ${IS_PHOTO_SQL}) AS photos,
      (SELECT COUNT(*) FROM pack_credits WHERE buyer_email = ?3 AND used_at IS NULL) AS prepaid,
      (SELECT payments.created_at ${REFUNDABLE_PAYMENT_SQL}) AS refundable_since,
      (SELECT ${freeAgainExpirySql("?4")} FROM events WHERE id = ?1) AS refunded_expiry`,
  ).bind(eventId, refundCutoff(now), hostEmail, now);
}

export function planUse(result: D1Result): PlanUse {
  const { photos, prepaid, refundable_since: paidAt, refunded_expiry: expiresAt } = Object(result.results[0]);
  return {
    photos: Number(photos),
    prepaidLeft: Number(prepaid),
    refund: typeof paidAt === "number" ? { daysLeft: refundDaysLeft(paidAt, Date.now()), expiresAt: Number(expiresAt) } : null,
  };
}
