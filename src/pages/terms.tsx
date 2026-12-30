import type { CompanySite } from "../core/queries";
import { TRY_OUT_PHOTOS } from "../core/event-start";
import { APP_NAME, formatCount } from "../core/html";
import { infoPage } from "./info-page";
import { EXTENSION_DAYS, FREE_KEPT_DAYS, KEPT_AFTER_PLAN, PAID_KEPT_DAYS } from "../core/kept-days";
import { STUDIO_GB } from "../core/studio-room";
import { FREE_EVENTS, FREE_PHOTOS, GRACE_DAYS, PAID_PHOTOS, REFUND_DAYS, REFUND_NOTICE_DAYS } from "../features/plans";
import { PRIVACY_CONTACT } from "./privacy";

export const TERMS_UPDATED = "29 Dec 2026";

function StudioTerms() {
  return (
    <>
      <h2>The monthly plan</h2>
      <p>
        The plan is paid every month, at the price shown before paying, until you cancel. It covers every personal event you make while it runs, with up to {formatCount(PAID_PHOTOS)} photos in each and every feature. The
        free events you already have move to it. A company’s events aren’t covered.
      </p>
      <p>
        All the events on your plan together have room for {STUDIO_GB} GB of original photos. When that is full, new uploads wait until there is room. We never delete anything to make room.
      </p>
      <p>
        An event on the plan is kept for {PAID_KEPT_DAYS} days after its last day, and you can extend it by {EXTENSION_DAYS} days as often as you like while the plan runs.
      </p>
      <p>
        You can cancel at any time, and the plan then runs to the end of the month you have paid for. If a payment fails, everything keeps working for {GRACE_DAYS} days, and then the plan ends. Once it has ended, your events take no
        new photos until you start it again. Each one is deleted {KEPT_AFTER_PLAN}, even one that hasn’t taken place yet, and the days you added by extending it no longer count. We email you the date for each event.
      </p>
    </>
  );
}

function StudioRefunds() {
  return (
    <p>
      Your first monthly payment can be refunded in full, once, within {REFUND_DAYS} days of paying, from the plan’s page. The plan then ends at once, and each of its events is deleted {FREE_KEPT_DAYS} days after its last day,
      or {FREE_KEPT_DAYS} days after the refund if that is later, but no later than {PAID_KEPT_DAYS} days after the refund, and never later than the date it already had. Later months aren’t refunded. If something we did stopped your
      events from working, email us at any time. None of this limits the rights you have by law.
    </p>
  );
}

function BoughtAfterPlan() {
  return (
    <p>
      An event you bought on its own after a monthly plan ended goes back to how it was before you paid, with at least {REFUND_NOTICE_DAYS} days left to download its photos if it had that long. If photos were added after you paid, it is
      deleted no later than {FREE_KEPT_DAYS} days after its last day, or {FREE_KEPT_DAYS} days after the refund if that is later.
    </p>
  );
}

export function termsPage(company: CompanySite | null = null, isHost = false, hasStudioPlan = false, areEventsSold = true): Promise<Response> {
  return infoPage({
    company,
    isHost,
    title: "Terms",
    updated: TERMS_UPDATED,
    lead: "By hosting an event or adding to one, you agree to these few rules.",
    children: (
      <>
        <h2>The service</h2>
        <p>{APP_NAME} is offered as is. We do our best to keep it running, but we can’t promise it will always work. Download your photos before the event expires.</p>

        <h2>Prices and payment</h2>
        <p>
          An event is free for up to {FREE_PHOTOS} photos. You can have {FREE_EVENTS} free events at a time. For up to {formatCount(PAID_PHOTOS)}, the host pays {areEventsSold ? "once for that event" : "monthly for every event they make"}, at the price shown before paying, however many guests come. {hasStudioPlan ? "Guests" : "There is no subscription, and guests"} never pay. Payments go through Stripe, so we never see a card number.
        </p>
        <p>
          Until the day before it starts, an event holds up to {TRY_OUT_PHOTOS} photos, {areEventsSold ? "on either plan" : "free or not"}. Once it holds more, changing its date no longer changes the day it is deleted.
        </p>
        {areEventsSold ? null : <p>Single events and packs of events are no longer sold. The ones already bought work as before, and an unused pack never expires.</p>}
        {hasStudioPlan ? <StudioTerms /> : null}

        <h2>Refunds</h2>
        {hasStudioPlan ? <StudioRefunds /> : null}
        <p>
          {areEventsSold ? "Changed your mind?" : "Bought an event on its own, before we stopped selling them?"} Within {REFUND_DAYS} days of paying for an event, choose “Refund this event” on its page, or email us, and you get everything you paid back. The event goes back to the free
          plan and is kept like a free event: it and its photos are deleted {FREE_KEPT_DAYS} days after its last day, or {FREE_KEPT_DAYS} days after the refund if that is later, and never later than the date it already had. We email you the
          date. The refund itself deletes no photo, and new ones can be added once the event holds fewer than {FREE_PHOTOS}. If something we did stopped your
          event from working, email us at any time. A pack of events can be refunded in full within {REFUND_DAYS} days of paying, as long as none of its events have been
          used. None of this limits the rights you have by law.
        </p>
        {hasStudioPlan ? <BoughtAfterPlan /> : null}

        <h2>Hosts and their link</h2>
        <p>Anyone with the event link can view and add photos, unless the host limits who can get in or who can add. Hosts are responsible for who they share the link with.</p>

        <h2>What may be uploaded</h2>
        <ul>
          <li>No illegal content.</li>
          <li>No content that shows people against their will.</li>
        </ul>

        <h2>Deleting</h2>
        <p>
          The host can delete anything in their event. Events and their photos are deleted for good after the event expires. See <a href="/privacy">Privacy</a> for the details.
        </p>

        <h2>Contact</h2>
        <p>
          For help, a refund or anything else, email <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a>.
        </p>
      </>
    ),
  });
}
