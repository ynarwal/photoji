import type { PlanUse } from "../../../core/feature";
import { IS_PHOTO_SQL } from "../../../core/photos";
import { refundCutoff, refundDaysLeft, REFUNDABLE_PAYMENT_SQL } from "../event-refunds/queries";

export function planUseStatement(env: Env, eventId: number, hostEmail: string): D1PreparedStatement {
  return env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM photos WHERE event_id = ?1 AND ${IS_PHOTO_SQL}) AS photos,
      (SELECT COUNT(*) FROM pack_credits WHERE buyer_email = ?3 AND used_at IS NULL) AS prepaid,
      (SELECT payments.created_at ${REFUNDABLE_PAYMENT_SQL}) AS refundable_since`,
  ).bind(eventId, refundCutoff(Date.now()), hostEmail);
}

export function planUse(result: D1Result): PlanUse {
  const { photos, prepaid, refundable_since: paidAt } = Object(result.results[0]);
  return {
    photos: Number(photos),
    prepaidLeft: Number(prepaid),
    refundDaysLeft: typeof paidAt === "number" ? refundDaysLeft(paidAt, Date.now()) : null,
  };
}
