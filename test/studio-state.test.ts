import { describe, expect, it } from "vitest";
import { decide, endOverdue, type Studio, type SubscriptionNow } from "../src/features/plans/studio/state";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-03-10T12:00:00Z");
const NAMED = { subscriptionId: "sub_1", customerId: "cus_1" };
const ROW = { id: 7, email: "studio@example.com", version: 3 };

const none: Studio = { ...ROW, state: "none" };
const active: Studio = { ...ROW, ...NAMED, state: "active", paidUntil: NOW + 20 * DAY, worksUntil: NOW + 34 * DAY };
const ending: Studio = { ...ROW, ...NAMED, state: "ending", paidUntil: NOW + 20 * DAY, worksUntil: NOW + 20 * DAY };
const late: Studio = { ...ROW, ...NAMED, state: "late", paidUntil: NOW - 3 * DAY, worksUntil: NOW + 11 * DAY };
const stopping: Studio = { ...ROW, ...NAMED, state: "stopping", whyEnded: "unpaid", paidUntil: NOW - 15 * DAY, worksUntil: NOW - DAY };
const ended: Studio = { ...ROW, ...NAMED, state: "ended", whyEnded: "cancelled", paidUntil: NOW - DAY, worksUntil: NOW - DAY };

const paid = (paidUntil = NOW + 30 * DAY, stopsAt: number | null = null): SubscriptionNow => ({ ...NAMED, kind: "paid", paidUntil, stopsAt, payment: null });
const unpaid = (hasFailed: boolean, stopsAt: number | null = null): SubscriptionNow => ({ ...NAMED, kind: "unpaid", hasFailed, stopsAt });
const over = (endedAt = NOW, isForNonPayment = false): SubscriptionNow => ({ ...NAMED, kind: "over", endedAt, isForNonPayment });
const other = (now: SubscriptionNow): SubscriptionNow => ({ ...now, subscriptionId: "sub_2" });

const next = (studio: Studio, now: SubscriptionNow, isTakenBack = false) => {
  const decision = decide(studio, now, isTakenBack, NOW);
  if (decision.kind !== "save") throw new Error(`Expected a change, got ${decision.kind}`);
  return decision;
};

describe("a studio whose month is paid", () => {
  it("runs until 14 days after the paid month, so a missed renewal message doesn't stop it", () => {
    expect(next(none, paid()).next).toEqual({ ...NAMED, state: "active", paidUntil: NOW + 30 * DAY, worksUntil: NOW + 44 * DAY });
  });

  it("runs exactly to the end of the paid month once it is cancelled", () => {
    expect(next(active, paid(NOW + 20 * DAY, NOW + 20 * DAY)).next).toMatchObject({ state: "ending", worksUntil: NOW + 20 * DAY });
  });

  it("isn't ending yet when it is cancelled for a later month", () => {
    expect(next(active, paid(NOW + 20 * DAY, NOW + 80 * DAY)).next).toMatchObject({ state: "active", worksUntil: NOW + 34 * DAY });
  });

  it("carries on when the host changes their mind before the end", () => {
    expect(next(ending, paid(NOW + 20 * DAY)).next).toMatchObject({ state: "active", worksUntil: NOW + 34 * DAY });
  });

  it("is over once the cancelled month has passed, even if Stripe hasn't closed it yet", () => {
    expect(next(ending, paid(NOW - HOUR, NOW - HOUR)).next).toMatchObject({ state: "stopping", whyEnded: "cancelled", worksUntil: NOW - HOUR });
  });

  it("recovers from a failed payment without another welcome", () => {
    const recovered = next(late, paid());
    expect(recovered.next).toMatchObject({ state: "active", paidUntil: NOW + 30 * DAY });
    expect(recovered.emailUntil).toBeNull();
  });
});

describe("a studio whose month isn't paid", () => {
  it("keeps the paid month it had while a renewal is still being charged", () => {
    const renewing: Studio = { ...active, paidUntil: NOW - HOUR, worksUntil: NOW + 14 * DAY - HOUR };
    expect(next(renewing, unpaid(false)).next).toMatchObject({ state: "active", paidUntil: NOW - HOUR, worksUntil: NOW + 14 * DAY - HOUR });
    expect(next(renewing, unpaid(false)).checkAt).toBe(NOW + HOUR);
  });

  it("has 14 days from the end of the paid month after a failed payment", () => {
    const renewing: Studio = { ...active, paidUntil: NOW - HOUR, worksUntil: NOW + 14 * DAY - HOUR };
    const failed = next(renewing, unpaid(true));
    expect(failed.next).toMatchObject({ state: "late", worksUntil: NOW + 14 * DAY - HOUR });
    expect(failed.emailUntil).toBe(NOW + DAY);
  });

  it("gets no new 14 days from a second unpaid month", () => {
    const secondMonth: Studio = { ...late, paidUntil: NOW - 32 * DAY, worksUntil: NOW - 18 * DAY };
    expect(next(secondMonth, unpaid(true)).next).toMatchObject({ state: "stopping", whyEnded: "unpaid", paidUntil: NOW - 32 * DAY, worksUntil: NOW - 18 * DAY });
  });

  it("stays over while Stripe still has it open", () => {
    expect(next(stopping, unpaid(true)).next).toMatchObject({ state: "stopping", whyEnded: "unpaid", worksUntil: NOW - DAY });
  });

  it("comes back when the money arrives before Stripe closed it", () => {
    expect(next(stopping, paid()).next).toMatchObject({ state: "active", worksUntil: NOW + 44 * DAY });
  });

  it("still gets its 14 days when Stripe gives up on the card sooner", () => {
    expect(next(late, over(NOW, true)).next).toMatchObject({ state: "late", worksUntil: NOW + 11 * DAY });
  });
});

describe("a studio Stripe has closed", () => {
  it("ends when Stripe says, never later than it already would", () => {
    expect(next(active, over(NOW - HOUR)).next).toMatchObject({ state: "ended", whyEnded: "cancelled", worksUntil: NOW - HOUR });
    expect(next(stopping, over(NOW)).next).toMatchObject({ state: "ended", whyEnded: "unpaid", worksUntil: NOW - DAY });
  });

  it("changes nothing when it is told again", () => {
    expect(decide(ended, over(NOW - DAY), false, NOW)).toEqual({ kind: "ignore" });
  });

  it("isn't looked at again", () => {
    expect(next(active, over()).checkAt).toBeNull();
  });
});

describe("a studio whose payment was taken back", () => {
  it("is over at once, and asks Stripe again until it is closed there", () => {
    const refunded = next(active, paid(), true);
    expect(refunded.next).toMatchObject({ state: "stopping", whyEnded: "refunded", worksUntil: NOW });
    expect(refunded.checkAt).toBe(NOW + HOUR);
    expect(refunded.emailUntil).toBe(NOW + DAY);
  });

  it("counts as refunded in whichever order the end and the refund arrive", () => {
    const refundedAfterEnd = next(ended, over(NOW - DAY), true);
    expect(refundedAfterEnd.next).toMatchObject({ state: "ended", whyEnded: "refunded" });
    expect(refundedAfterEnd.emailUntil).toBe(NOW + DAY);
  });

  it("never starts, and sends no email, when the refund came first", () => {
    const never = next(none, paid(), true);
    expect(never.next).toMatchObject({ state: "stopping", whyEnded: "refunded", worksUntil: NOW });
    expect(never.emailUntil).toBeNull();
  });
});

describe("a message about another subscription", () => {
  it("gives back a second one while the first runs", () => {
    for (const studio of [active, ending, late]) expect(decide(studio, other(paid()), false, NOW)).toEqual({ kind: "give-back" });
  });

  it("starts a new one once the first has ended", () => {
    expect(next(ended, other(paid())).next).toMatchObject({ state: "active", subscriptionId: "sub_2" });
    expect(next(ended, other(paid())).emailUntil).toBe(NOW + DAY);
  });

  it("waits while the first is still to be closed at Stripe, so it isn't forgotten", () => {
    expect(decide(stopping, other(paid()), false, NOW)).toEqual({ kind: "wait" });
  });

  it("leaves the plan alone when the other one is over or was never paid", () => {
    for (const studio of [none, active, ended]) {
      expect(decide(studio, other(over()), false, NOW)).toEqual({ kind: "ignore" });
      expect(decide(studio, other(unpaid(true)), false, NOW)).toEqual({ kind: "not-paid-yet" });
      expect(decide(studio, { subscriptionId: "sub_2", customerId: "cus_1", kind: "not-started" }, false, NOW)).toEqual({ kind: "not-paid-yet" });
    }
  });
});

describe("when Stripe is asked again without a message", () => {
  it.each<[string, Studio, SubscriptionNow, number | null]>([
    ["at the end of the paid month", none, paid(), NOW + 30 * DAY],
    ["at the end of a cancelled month", active, paid(NOW + 20 * DAY, NOW + 20 * DAY), NOW + 20 * DAY],
    ["every day after a failed payment", late, unpaid(true), NOW + DAY],
    ["on the last day of the 14", { ...late, paidUntil: NOW - 14 * DAY + HOUR, worksUntil: NOW + HOUR }, unpaid(true), NOW + HOUR],
  ])("%s", (_, studio, now, checkAt) => {
    expect(next(studio, now).checkAt).toBe(checkAt);
  });
});

describe("a studio past its last moment while Stripe can't be reached", () => {
  it("is over all the same", () => {
    expect(endOverdue({ ...ending, worksUntil: NOW - 1 }, false, NOW)?.next).toMatchObject({ state: "stopping", whyEnded: "cancelled", worksUntil: NOW - 1 });
    expect(endOverdue({ ...late, worksUntil: NOW }, false, NOW)?.next).toMatchObject({ state: "stopping", whyEnded: "unpaid", worksUntil: NOW });
    expect(endOverdue({ ...active, worksUntil: NOW }, true, NOW)?.next).toMatchObject({ state: "stopping", whyEnded: "refunded" });
  });

  it("carries on until that moment", () => {
    for (const studio of [none, active, ending, late, stopping, ended]) expect(endOverdue(studio, false, NOW)).toBeNull();
  });
});
