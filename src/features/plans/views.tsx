import { clientScriptUrl } from "../../core/client-scripts";
import { isStudioOver } from "../../core/event";
import { formatCount, formatEventDate } from "../../core/html";
import type { PlanUse, RefundTerms } from "../../core/feature";
import { SheetHeader } from "../../core/layout";
import { EXTENSION_DAYS, FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../../core/kept-days";
import type { OwnedEvent } from "../../core/host-session";
import { expiryDate } from "../expiry";
import { canBuy, canUpgrade, FREE_PHOTOS, PAID_PHOTOS, photoLimit, photoTicks, planName, prepaidLine, type CheckoutReturn } from "./plan";
import { eventPrice, REFUND_DAYS, type Currency } from "./prices";

export const UPGRADE_CSS = `
#upgrade-sheet form { margin: 0; }
#upgrade-sheet .prepaid { margin: 0 0 var(--space-lg); padding: 0 0 var(--space-lg); border-bottom: 1px solid var(--hairline); }
#upgrade-sheet form button { width: 100%; min-height: 52px; margin: var(--space-md) 0 0; font: 600 17px/1.2 var(--font); font-variant-numeric: tabular-nums; }
#upgrade-sheet ul { margin: 0; padding: 0; list-style: none; }
#upgrade-sheet li { padding: 12px 0; border-top: 1px solid var(--hairline); color: var(--fg); font: 400 15px/1.4 var(--font); text-wrap: pretty; }
#upgrade-sheet li:first-child { border-top: 0; }
#upgrade-sheet .refund-note { margin: var(--space-md) 0 0; }
.upgrade-card .count { margin: 0; color: var(--faint); font: 400 14px/1.3 var(--font); }
.upgrade-card .count b { color: var(--fg); font: 500 24px/1 var(--mono); font-variant-numeric: tabular-nums; }
.upgrade-card .ticks { display: flex; gap: 3px; margin: var(--space-md) 0; }
.upgrade-card .ticks i { flex: 1; max-width: 6px; height: 16px; border-radius: 1px; background: var(--track); }
.upgrade-card .ticks i.on { background: var(--fg); }
.upgrade-card .plan-note { margin: 0; color: var(--muted); font: 400 13px/1.5 var(--font); text-wrap: pretty; }
.upgrade-card .plan-note.full { color: var(--fg); font: 600 15px/1.4 var(--font); }
.upgrade-card > button { display: flex; align-items: center; gap: 12px; width: auto; min-height: 44px; margin: var(--space-md) 0 0 auto; }
.upgrade-card #upgrade .value { color: var(--muted); font: 500 13px/1.3 var(--mono); font-variant-numeric: tabular-nums; }
@media (min-width: 600px) { .upgrade-card .count b { font-size: 30px; } }
`;

const RETURN_WORDS: Record<Exclude<CheckoutReturn, "confirming">, string> = {
  prepaid: `You used a prepaid event. This event now has room for ${formatCount(PAID_PHOTOS)} photos.`,
  upgraded: `Thanks, your payment went through. This event now has room for ${formatCount(PAID_PHOTOS)} photos, and an upload waiting in another tab carries on by itself.`,
  refunded: "Your refund is on its way. Stripe gives the money back to the card you paid with, which usually takes 5 to 10 days.",
};

function CheckoutNote({ checkout }: { checkout: CheckoutReturn }) {
  if (checkout === "confirming") {
    return (
      <p class="plan-note" role="status" id="payment-confirming">
        Thanks. Stripe is confirming your payment, and your event upgrades as soon as it does.
        <script type="module" src={clientScriptUrl("payment-confirming")} />
      </p>
    );
  }
  return (
    <p class="plan-note" role="status" id="payment-done">
      {RETURN_WORDS[checkout]}
    </p>
  );
}

const FREE_NOTE = `A free event has room for ${FREE_PHOTOS} photos and is kept for ${FREE_KEPT_DAYS} days after its last day. Upgrade for up to ${formatCount(PAID_PHOTOS)} photos, every feature and ${PAID_KEPT_DAYS} days.`;

const STUDIO_NOTE = "Your Studio plan covers this event, with every paid feature.";
const PAID_NOTE = "Every paid feature is included, and there’s nothing more to pay.";

function includedNote(plan: OwnedEvent["plan"]): string {
  if (plan === "studio") return STUDIO_NOTE;
  return canUpgrade(plan) ? FREE_NOTE : PAID_NOTE;
}

function PlanNote({ event, photos, limit }: { event: OwnedEvent; photos: number; limit: number }) {
  const isFree = canUpgrade(event.plan);
  if (isStudioOver(event)) {
    return (
      <>
        <p class="plan-note full">Your Studio plan has ended, so this event takes no new photos.</p>
        <p class="plan-note">Buy this event on its own, once, and it has room for {formatCount(PAID_PHOTOS)} photos again.</p>
      </>
    );
  }
  if (photos > limit) {
    return (
      <p class="plan-note" id="photos-full">
        This event holds {formatCount(photos)} photos, and a {isFree ? "free" : "paid"} event has room for {formatCount(limit)}. They all stay until the event expires. To add more, {isFree ? "upgrade or delete" : "delete"} photos.
      </p>
    );
  }
  if (photos === limit) {
    return (
      <>
        <p class="plan-note full" id="photos-full">
          This event is full, so nobody can add more photos.
        </p>
        <p class="plan-note">{isFree ? `Upgrade for room for ${formatCount(PAID_PHOTOS)}, or open your event and delete photos you don’t need.` : "To make room, open your event and delete photos you don’t need."}</p>
      </>
    );
  }
  return <p class="plan-note">{includedNote(event.plan)}</p>;
}

function PhotoTicks({ photos, limit }: { photos: number; limit: number }) {
  return (
    <div class="ticks" aria-hidden="true">
      {photoTicks(photos, limit).map((isOn) => (
        <i class={isOn ? "on" : undefined} />
      ))}
    </div>
  );
}

type PlanCardProps = { event: OwnedEvent; currency: Currency; checkout: CheckoutReturn | null; use: PlanUse };

export function PlanCard({ event, currency, checkout, use }: PlanCardProps) {
  const limit = photoLimit(event.plan);
  if (limit === null) return null;
  const packsLeft = canBuy(event) ? prepaidLine(use.prepaidLeft) : null;
  return (
    <div class="sharecard upgrade-card">
      <h2 class="section-label">{planName(event.plan)} plan</h2>
      <p class="count">
        <b>{formatCount(use.photos)}</b> of {formatCount(limit)} photos
      </p>
      <PhotoTicks photos={use.photos} limit={limit} />
      {checkout ? <CheckoutNote checkout={checkout} /> : null}
      {checkout && use.photos <= limit ? null : <PlanNote event={event} photos={use.photos} limit={limit} />}
      <p class="plan-note kept">Photos are kept until {formatEventDate(expiryDate(event))}.</p>
      {packsLeft ? <p class="plan-note prepaid-left">You have {packsLeft}.</p> : null}
      {canBuy(event) ? (
        <button type="button" class="secondary" id="upgrade" data-sheet="upgrade-sheet">
          <span>{isStudioOver(event) ? "Buy this event" : "Upgrade"}</span>
          <span class="value">{eventPrice(currency)}</span>
        </button>
      ) : null}
      {use.refund === null ? null : <RefundOffer daysLeft={use.refund.daysLeft} />}
    </div>
  );
}

function RefundOffer({ daysLeft }: { daysLeft: number }) {
  return (
    <>
      <p class="plan-note">Changed your mind? You can get a full refund for {daysLeft === 1 ? "1 more day" : `${daysLeft} more days`}.</p>
      <button type="button" class="secondary" id="refund" data-sheet="refund-sheet">
        Refund this event
      </button>
    </>
  );
}

function refundedExpiryWords(event: OwnedEvent, { expiresAt, goesBackTo }: RefundTerms): string {
  const [paidDay, freeDay] = [formatEventDate(expiryDate(event)), formatEventDate(expiryDate({ expires_at: expiresAt }))];
  if (paidDay === freeDay) return `The refund deletes no photo: it and its photos are still deleted on ${paidDay}. Download them before then.`;
  if (goesBackTo === "studio") return `The refund deletes no photo. Refund it today, and it and its photos are deleted on ${freeDay}, not ${paidDay}. Download them before then.`;
  return `The refund deletes no photo, but a free event is kept for less time. Refund it today, and it and its photos are deleted on ${freeDay}, not ${paidDay}. Download them before then, or pay again to keep them longer.`;
}

function refundWords({ studio_until }: OwnedEvent, goesBackTo: RefundTerms["goesBackTo"]) {
  if (goesBackTo === "free") {
    const after = `While it holds ${FREE_PHOTOS} photos or more, nobody can add another. The slideshow stops, and a password or any other paid setting stays on until you turn it off.`;
    return { back: "it goes back to the free plan", after, button: "Refund and go back to free" };
  }
  const isPlanRunning = studio_until !== null && studio_until > Date.now();
  if (isPlanRunning) return { back: "your Studio plan covers it from then on", after: "Its photos count towards the plan’s storage.", button: "Refund this event" };
  return { back: "it goes back to how it was when your Studio plan ended", after: "Nobody can add more photos to it.", button: "Refund this event" };
}

export function RefundSheet({ event, terms }: { event: OwnedEvent; terms: RefundTerms }) {
  const { back, after, button } = refundWords(event, terms.goesBackTo);
  return (
    <dialog id="refund-sheet" class="sheet" aria-labelledby="refund-title" aria-describedby="refund-note">
      <SheetHeader>
        <h2 id="refund-title">Refund this event?</h2>
      </SheetHeader>
      <p class="note" id="refund-note">
        You get back everything you paid for it, and {back}. {refundedExpiryWords(event, terms)} {after}
      </p>
      <form method="post" action={`/host/events/${event.id}/refund`}>
        <button type="submit" class="danger">
          {button}
        </button>
      </form>
    </dialog>
  );
}

function PrepaidOffer({ eventId, left }: { eventId: number; left: number }) {
  return (
    <form method="post" action={`/host/events/${eventId}/use-prepaid`} class="prepaid">
      <p class="note">You’ve already paid for this with a pack, so there’s nothing more to pay.</p>
      <button type="submit">{left === 1 ? "Use your last prepaid event" : `Use 1 of your ${left} prepaid events`}</button>
    </form>
  );
}

function AfterStudioKept({ event }: { event: OwnedEvent }) {
  return (
    <>
      <li>
        Kept until {formatEventDate(expiryDate(event))}, or {PAID_KEPT_DAYS} days after the event’s last day if that is later
      </li>
      {event.extended === 0 ? <li>Extend it once by another {EXTENSION_DAYS} days</li> : null}
    </>
  );
}

type UpgradeSheetProps = { event: OwnedEvent; currency: Currency; openOnLoad: boolean; prepaidLeft: number };

export function UpgradeSheet({ event, currency, openOnLoad, prepaidLeft }: UpgradeSheetProps) {
  if (!canBuy(event)) return null;
  const isAfterStudio = isStudioOver(event);
  return (
    <dialog id="upgrade-sheet" class="sheet" aria-labelledby="upgrade-title" data-open-on-load={openOnLoad ? "" : undefined}>
      <SheetHeader>
        <h2 id="upgrade-title">{isAfterStudio ? "Buy this event" : "Upgrade this event"}</h2>
      </SheetHeader>
      {isAfterStudio ? <p class="note">Your Studio plan has ended. Buy this event on its own, and it takes new photos again.</p> : null}
      {prepaidLeft > 0 ? <PrepaidOffer eventId={event.id} left={prepaidLeft} /> : null}
      <ul>
        <li>Up to {formatCount(PAID_PHOTOS)} photos, and any number of guests</li>
        {isAfterStudio ? <AfterStudioKept event={event} /> : <li>Kept for {PAID_KEPT_DAYS} days after the event’s last day</li>}
        <li>Slideshow, approval, password, invite-only and the surprise reveal</li>
        {event.site_id === null ? null : <li>Your company’s theme on every page guests see</li>}
      </ul>
      <form method="post" action={`/host/events/${event.id}/upgrade`}>
        <input type="hidden" name="currency" value={currency} />
        <button type="submit" class={prepaidLeft > 0 ? "secondary" : undefined}>
          Pay {eventPrice(currency)}
        </button>
      </form>
      <p class="note refund-note">You pay once, on Stripe. Changed your mind? Refund it from this event’s page within {REFUND_DAYS} days and get everything back.</p>
    </dialog>
  );
}
