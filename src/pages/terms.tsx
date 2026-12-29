import type { CompanySite } from "../core/queries";
import { TRY_OUT_PHOTOS } from "../core/event-start";
import { APP_NAME, formatCount } from "../core/html";
import { infoPage } from "./info-page";
import { FREE_KEPT_DAYS } from "../core/kept-days";
import { FREE_EVENTS, FREE_PHOTOS, PAID_PHOTOS, REFUND_DAYS } from "../features/plans";
import { PRIVACY_CONTACT } from "./privacy";

export const TERMS_UPDATED = "29 Dec 2026";

export function termsPage(company: CompanySite | null = null, isHost = false): Promise<Response> {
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
          An event is free for up to {FREE_PHOTOS} photos. You can have {FREE_EVENTS} free events at a time. For up to {formatCount(PAID_PHOTOS)}, the host pays once for that event, at the price shown before paying, however many guests come. There is no
          subscription, and guests never pay. Payments go through Stripe, so we never see a card number.
        </p>
        <p>
          Until the day before it starts, an event holds up to {TRY_OUT_PHOTOS} photos, on either plan. Once it holds more, changing its date no longer changes the day it is deleted.
        </p>

        <h2>Refunds</h2>
        <p>
          Changed your mind? Within {REFUND_DAYS} days of paying for an event, choose “Refund this event” on its page, or email us, and you get everything you paid back. The event goes back to the free
          plan and is kept like a free event: it and its photos are deleted {FREE_KEPT_DAYS} days after its last day, or {FREE_KEPT_DAYS} days after the refund if that is later, and never later than the date it already had. We email you the
          date. The refund itself deletes no photo, and new ones can be added once the event holds fewer than {FREE_PHOTOS}. If something we did stopped your
          event from working, email us at any time. A pack of events can be refunded in full within {REFUND_DAYS} days of paying, as long as none of its events have been
          used. None of this limits the rights you have by law.
        </p>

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
