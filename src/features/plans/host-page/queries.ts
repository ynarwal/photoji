import { freeAgainExpirySql } from "../../../core/event";
import type { PlanUse } from "../../../core/feature";
import { IS_PHOTO_SQL } from "../../../core/photos";
import { REFUND_NOTICE_MS } from "../queries";
import { refundCutoff, refundDaysLeft, REFUNDABLE_PAYMENT_SQL } from "../event-refunds/queries";

export function planUseStatement(env: Env, eventId: number, hostEmail: string): D1PreparedStatement {
  const now = Date.now();
  return env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM photos WHERE event_id = ?1 AND ${IS_PHOTO_SQL}) AS photos,
      (SELECT COUNT(*) FROM pack_credits WHERE buyer_email = ?3 AND used_at IS NULL) AS prepaid,
      (SELECT payments.created_at ${REFUNDABLE_PAYMENT_SQL}) AS refundable_since,
      (SELECT payment_refunds.plan_before ${REFUNDABLE_PAYMENT_SQL}) AS plan_before,
      (SELECT ${freeAgainExpirySql("?4")} FROM events WHERE id = ?1) AS free_again_expiry,
      (SELECT CASE WHEN EXISTS (SELECT 1 FROM studios WHERE studios.id = events.studio_id AND works_until > ?4) THEN expires_at
          ELSE MIN(expires_at, MAX((SELECT payment_refunds.expires_before ${REFUNDABLE_PAYMENT_SQL}), ?4 + ?5),
            CASE WHEN EXISTS (SELECT 1 FROM photos WHERE event_id = ?1 AND created_at >= (SELECT payments.created_at ${REFUNDABLE_PAYMENT_SQL})) THEN ${freeAgainExpirySql("?4")} ELSE expires_at END) END
        FROM events WHERE id = ?1) AS studio_again_expiry`,
  ).bind(eventId, refundCutoff(now), hostEmail, now, REFUND_NOTICE_MS);
}

export function planUse(result: D1Result): Omit<PlanUse, "wayUp"> {
  const { photos, prepaid, refundable_since: paidAt, plan_before: planBefore, free_again_expiry: freeAgain, studio_again_expiry: studioAgain } = Object(result.results[0]);
  const goesBackTo = planBefore === "studio" ? "studio" : "free";
  return {
    photos: Number(photos),
    prepaidLeft: Number(prepaid),
    refund: typeof paidAt === "number" ? { daysLeft: refundDaysLeft(paidAt, Date.now()), expiresAt: Number(goesBackTo === "studio" ? studioAgain : freeAgain), goesBackTo } : null,
  };
}
