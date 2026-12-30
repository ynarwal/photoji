import type { CompanySite } from "../core/queries";
import { TRY_OUT_PHOTOS } from "../core/event-start";
import { EXTENSION_DAYS, FREE_KEPT_DAYS, KEPT_AFTER_PLAN, PAID_KEPT_DAYS } from "../core/kept-days";
import { infoPage } from "./info-page";

export const PRIVACY_UPDATED = "30 Dec 2026";
export const PRIVACY_CONTACT = EMAIL_FROM;

type HowLong = { paidEvent: string; longer: string };

const PAID_EVENTS: HowLong = { paidEvent: "a paid event", longer: `A host can extend a paid event once, by ${EXTENSION_DAYS} days.` };

const WITH_THE_PLAN: HowLong = {
  paidEvent: "one that is on the monthly plan or was paid for on its own",
  longer: `While the plan runs, its host can extend an event by ${EXTENSION_DAYS} days as often as they like. One paid for on its own can be extended once. Once the plan ends, each of its events is deleted ${KEPT_AFTER_PLAN}. If the first payment is refunded, that is ${FREE_KEPT_DAYS} days after the event’s last day or after the refund, whichever is later, but no later than ${PAID_KEPT_DAYS} days after the refund or the date it already had.`,
};

export function privacyPage(company: CompanySite | null = null, isHost = false, hasStudioPlan = false): Promise<Response> {
  const { paidEvent, longer } = hasStudioPlan ? WITH_THE_PLAN : PAID_EVENTS;
  return infoPage({
    company,
    isHost,
    title: "Privacy",
    updated: PRIVACY_UPDATED,
    lead: "Hosts trust this app with their guests’ photos. Here is what happens to them.",
    children: (
      <>
        <h2>What we store</h2>
        <ul>
          <li>For each event: its name and date, and the photographer’s business name if they add one.</li>
          <li>
            A photographer’s brand, if they set one up: their business name, logo, colour and website. Anyone with one of their event links can see it, and the logo is in the emails their guests get.
            They can remove it at any time, and we then delete it, with the logo’s files. We keep it until they do.
          </li>
          <li>For each host: their email address.</li>
          <li>For each guest: the name they type in, which is shown next to what they add.</li>
          <li>A guest’s email address, if the host invites them by email or they ask to be emailed about new photos.</li>
          <li>A guest’s request to book the photographer, if they send one.</li>
          <li>The photos guests upload, and the thumbnails we make from them.</li>
          <li>
            The file names of photos the host adds, like DSC_0412.jpg, so a photo can be matched to the file on the host’s computer. Guests never see them, and we don’t keep the names of guests’
            files. Each name is deleted with its photo.
          </li>
          <li>Face data for the photos, locked so that we cannot read it, while the host lets guests find the photos they’re in. “Finding photos you’re in” below says how.</li>
          <li>Likes and comments. The host can see which photos each guest liked.</li>
          <li>For each payment: the amount, what it was for and Stripe’s reference for it. Never a card number.</li>
          {hasStudioPlan ? (
            <li>
              For a host with the monthly plan: their email address, Stripe’s references for them and the plan, and the dates it is paid to. We keep this after the plan ends, so we know whether
              their one refund has been used.
            </li>
          ) : null}
          <li>
            For each pack of events a host buys: their email address, and which events they used it on. We keep this after those events are deleted, so we know how many are left. If they saved a logo and
            colour while the app offered that, we still have them but no longer use them.
          </li>
          <li>Feedback you send us from the feedback page, and your email address if you leave it for a reply. We also keep the internet address it came from, apart from the note and for about a day at most, to stop floods of messages.</li>
        </ul>

        <h2>Who can see your photos</h2>
        <p>
          Only people who have the event link. Without it, nobody can see an event, its photos or its thumbnails. If the host adds a password, guests need the link and the password. If the host makes
          the event invite-only, only invited guests get in.
        </p>

        <h2>Details inside a photo</h2>
        <p>
          Phones can save details inside a photo, such as when and where it was taken. We keep most photos exactly as they were uploaded, so anyone who can download the original may be able to see
          those details. To keep a place private, remove the location from the photo before you add it.
        </p>

        <h2>AI photo check</h2>
        <p>
          A host can have new photos checked for anything inappropriate. It is off unless the host turns it on. Then an AI model run by Cloudflare checks a small copy of each new photo guests add.
          Cloudflare doesn’t keep it or train on it.
        </p>

        <h2>Finding photos you’re in</h2>
        <p>
          Guests can find the photos they’re in. It is on for new events unless the host turns it off, and a guest uses it only by taking a selfie. The selfie never leaves your phone, and the matching
          happens there.
        </p>
        <p>
          To make the search fast, we store face data we cannot read. While it is on, the host’s browser looks for faces in every photo in the event, including those of people who never use the search.
          It turns each face into a list of numbers and locks the lists with a key before sending them to us. The key is part of the event’s full link, after the #, and browsers never send that part to
          us. Anyone with the full link has the key, and still needs access to the event to get the locked lists. This protects the face data if someone reads our database, logs or backups. It would not
          protect it if we changed this site’s own code to send us the key, which we don’t do. We can see which photos have face data and roughly how many faces are in each, but not whose.
        </p>
        <p>
          A guest’s phone downloads the locked lists, unlocks them with the key from the link, keeps the photos that look like them and forgets the rest. If the link came without the key, or a photo has
          no face data yet, the phone looks for faces in the photos themselves, which takes longer. So a long check can carry on later, the phone keeps the numbers that describe the guest’s own face and
          which photos it has checked and found, for that event only. It never keeps the selfie. The browser may keep a copy of the locked lists, and the key, so it doesn’t have to fetch them again.
          Showing, downloading or sharing the photos it found means asking us for them, so we could work out which ones it found.
        </p>
        <p>
          About a guest who uses the search, we only store that they turned it on. Turning it off deletes that, and the numbers and results on the phone. If the host turns it off, we delete the event’s
          face data straight away, and the phone deletes what it kept on the next visit. A photo’s face data is also deleted with the photo, and all of it with the event.
          Locked lists we deleted can still be recovered from our database’s backups for up to 30 days.
        </p>

        <h2>Analytics and ads</h2>
        <p>Nothing goes to analytics or ad services. We don’t track you across sites and we don’t sell your data.</p>

        <h2>Payments</h2>
        <p>
          When a host pays{hasStudioPlan ? "" : " for a bigger event"}, they pay on Stripe’s own page. We send Stripe the host’s email address, {hasStudioPlan ? "what they are buying" : "the size of the event"} and the price. Stripe collects the card details and handles
          them under its own privacy policy. Guests never pay, so nothing about them goes to Stripe.
        </p>

        <h2 id="booking">Booking requests</h2>
        <p>
          A photographer can put a Book button on their gallery. If you use it, we store your name, your email address or phone number, and your message, and we email them to the photographer. On a
          company’s event, the company’s current members can read them too. Other guests never see them. The photographer can delete your request at any time, and we delete our copy with the event. An
          email that was already sent stays in their inbox. To stop floods of messages, we also keep the internet address each request came from, for two days at most.
        </p>

        <h2>Email</h2>
        <p>We send sign-in links and event emails through Resend. Resend sees the address it is sending to and the message. Feedback you send us reaches our inbox the same way.</p>

        <h2>Notifications</h2>
        <p>
          Hosts and guests can turn on notifications about new photos for each phone or computer they use. We then keep the address their browser gives us for that device until they turn it off or the
          event is deleted. The message goes through the browser maker’s own service (Google, Apple, Mozilla or Microsoft), encrypted so only that device can read it. It gives the event’s name and how
          many photos arrived, never a photo or a guest’s name.
        </p>

        <h2>How long we keep things</h2>
        <p>
          A free event and its photos are deleted for good {FREE_KEPT_DAYS} days after its last day, and {paidEvent} {PAID_KEPT_DAYS} days after. The days count from when the event was created if that is
          later, or if its date is more than two years ahead. {longer} A refunded event is kept like a free one, or for {FREE_KEPT_DAYS} days after the refund if that is later, but never longer than before. Events made or paid for before we shortened these times keep the later date they were given. If the host changes an event’s date, the day it is deleted moves with it, earlier or later. Once the event holds more than {TRY_OUT_PHOTOS} photos, a new date no longer moves it. Our record of a payment is deleted with its event. Records of packs are kept, so a used one stays used. Feedback is kept until you ask us to delete it. Stripe keeps its own. Hosts get warning emails first, so
          they can download everything.
        </p>

        <h2>Deleting sooner</h2>
        <p>
          Hosts can delete any photo from the event page at any time, or the whole event and its photos from the event’s settings. If you can’t sign in, email{" "}
          <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a> from the host’s address and name the event.
        </p>
      </>
    ),
  });
}
