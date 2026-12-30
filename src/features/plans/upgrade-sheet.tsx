import { isStudioOver } from "../../core/event";
import type { PlanUse } from "../../core/feature";
import type { OwnedEvent } from "../../core/host-session";
import { formatCount, formatEventDate } from "../../core/html";
import { EXTENSION_DAYS, PAID_KEPT_DAYS } from "../../core/kept-days";
import { SheetHeader } from "../../core/layout";
import { STUDIO_GB } from "../../core/studio-room";
import { expiryDate } from "../expiry";
import { PAID_PHOTOS } from "./plan";
import { eventPrice, REFUND_DAYS, studioMonth, type Currency } from "./prices";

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

function EventForSale({ event, currency, hasPrepaid }: { event: OwnedEvent; currency: Currency; hasPrepaid: boolean }) {
  return (
    <>
      <form method="post" action={`/host/events/${event.id}/upgrade`}>
        <input type="hidden" name="currency" value={currency} />
        <button type="submit" class={hasPrepaid ? "secondary" : undefined}>
          Pay {eventPrice(currency)}
        </button>
      </form>
      <p class="note refund-note">You pay once, on Stripe. Changed your mind? Refund it from this event’s page within {REFUND_DAYS} days and get everything back.</p>
    </>
  );
}

function PlanForSale({ event, currency, hasPrepaid }: { event: OwnedEvent; currency: Currency; hasPrepaid: boolean }) {
  return (
    <>
      {hasPrepaid ? <p class="note">Or start the monthly plan, for every event you shoot:</p> : null}
      <ul>
        <li>Every event you shoot, with up to {formatCount(PAID_PHOTOS)} photos in each</li>
        <li>{STUDIO_GB} GB for the original photos in all of them together</li>
        <li>
          Kept for {PAID_KEPT_DAYS} days after an event’s last day, and {EXTENSION_DAYS} days longer whenever you ask
        </li>
        <li>Slideshow, approval, password, invite-only and the surprise reveal</li>
      </ul>
      <form method="post" action={`/host/events/${event.id}/upgrade`}>
        <input type="hidden" name="currency" value={currency} />
        <input type="hidden" name="buy" value="plan" />
        <button type="submit" class={hasPrepaid ? "secondary" : undefined}>
          Start the plan for {studioMonth(currency)}
        </button>
      </form>
      <p class="note refund-note">
        You pay on Stripe, once a month, and can cancel any time. Changed your mind? Your first payment comes back in full within {REFUND_DAYS} days, once for each photographer.
      </p>
    </>
  );
}

function EventIncludes({ event }: { event: OwnedEvent }) {
  return (
    <ul>
      <li>Up to {formatCount(PAID_PHOTOS)} photos, and any number of guests</li>
      {isStudioOver(event) ? <AfterStudioKept event={event} /> : <li>Kept for {PAID_KEPT_DAYS} days after the event’s last day</li>}
      <li>Slideshow, approval, password, invite-only and the surprise reveal</li>
      {event.site_id === null ? null : <li>Your company’s theme on every page guests see</li>}
    </ul>
  );
}

const AGAIN = {
  event: { title: "Buy this event", lead: "Your plan has ended. Buy this event on its own, and it takes new photos again." },
  plan: { title: "Start the plan again", lead: "Your plan has ended. Start it again, and this event takes new photos again." },
};
const FIRST_TIME = {
  event: { title: "Upgrade this event", lead: null },
  plan: { title: "One plan for every event", lead: "Start the plan, and this event has room for more photos straight away." },
};

type UpgradeSheetProps = { event: OwnedEvent; currency: Currency; openOnLoad: boolean; use: PlanUse };

export function UpgradeSheet({ event, currency, openOnLoad, use: { wayUp, prepaidLeft } }: UpgradeSheetProps) {
  if (wayUp === null) return null;
  const { title, lead } = (isStudioOver(event) ? AGAIN : FIRST_TIME)[wayUp === "plan" ? "plan" : "event"];
  const hasPrepaid = prepaidLeft > 0;
  return (
    <dialog id="upgrade-sheet" class="sheet" aria-labelledby="upgrade-title" data-open-on-load={openOnLoad ? "" : undefined}>
      <SheetHeader>
        <h2 id="upgrade-title">{title}</h2>
      </SheetHeader>
      {lead ? <p class="note">{lead}</p> : null}
      {hasPrepaid ? <PrepaidOffer eventId={event.id} left={prepaidLeft} /> : null}
      {wayUp === "plan" ? <PlanForSale event={event} currency={currency} hasPrepaid={hasPrepaid} /> : <EventIncludes event={event} />}
      {wayUp === "event" ? <EventForSale event={event} currency={currency} hasPrepaid={hasPrepaid} /> : null}
    </dialog>
  );
}
