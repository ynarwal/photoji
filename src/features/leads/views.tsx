import { clientScriptUrl } from "../../core/client-scripts";
import type { Website } from "../../core/brand";
import { GUEST_NAME_MAX } from "../../core/event";
import type { OwnedEvent } from "../../core/host-session";
import { formatCount, formatEventDate } from "../../core/html";
import { SheetHeader, type LookLogo } from "../../core/layout";
import { brandPagePath } from "../../core/host-pages";
import type { Setting } from "../../core/setting";
import { MAIL_ICON } from "../../icons";
import { expiryDate } from "../expiry";
import { BUSINESS_NAME_MAX, type Booking } from "./booking";
import { CONTACT_MAX, contactLink, contactText, MESSAGE_MAX, type Lead } from "./lead";

const SETTING_TITLE = "Book button";

export const LEADS_CSS = `
#book { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); padding: var(--space-xs) max(var(--space-md), calc((100% - var(--photos)) / 2)) var(--space-sm); }
body.event > #book { padding-top: calc(10px + env(safe-area-inset-top)); border-top: var(--brand-line, 0); }
body.event > #book ~ #top:not(.compact) { padding-top: 2px; border-top: 0; }
body.event > #book ~ #top h1 { font: 600 16px/1.25 var(--font); letter-spacing: -0.01em; }
#book > p { display: flex; flex-wrap: wrap; column-gap: var(--space-sm); min-width: 0; margin: 0; color: var(--muted); font: 400 13px/18px var(--font); }
#book > p strong { flex: 0 0 100%; color: var(--fg); font: 700 20px/1.15 var(--font-head); letter-spacing: -0.02em; overflow-wrap: anywhere; }
#book .studio-logo { flex: 0 0 100%; line-height: 0; }
#book .studio-logo img { width: auto; height: auto; max-width: min(200px, 100%); max-height: 40px; margin-bottom: var(--space-xs); border-radius: 4px; }
#book .studio-logo + strong { flex: none; max-width: 100%; font: 600 13px/18px var(--font); letter-spacing: 0; }
#book .website { max-width: 100%; margin-block: -13px; color: var(--fg); overflow-wrap: anywhere; text-underline-offset: 3px; }
#book-open { flex: none; min-height: 44px; margin: 0; padding: 0 20px; border-color: transparent; background: var(--surface-2); box-shadow: none; font: 600 15px/1 var(--font); }
#book-form label { display: block; margin: var(--space-md) 0 0; }
#book-form :is(input, textarea) { display: block; box-sizing: border-box; width: 100%; margin-top: var(--space-sm); }
#book-form textarea { min-height: 96px; resize: vertical; }
#book-form [aria-invalid="true"] { border-color: var(--danger-text); }
#book-form button { margin-top: var(--space-md); }
#book-form .kept, #leads :is(.note, .unsent) { margin: var(--space-md) 0 0; color: var(--muted); font: 400 13px/1.5 var(--font); }
#book-sent p { margin: 0 0 var(--space-md); overflow-wrap: anywhere; }
#book-sent:focus { outline: none; }
#booking-sheet form { margin-bottom: var(--space-md); }
#leads > .note { margin: 0 0 var(--space-md); }
#leads ul { margin: 0; padding: 0; list-style: none; }
#leads li { padding: var(--space-md) 0; border-top: 1px solid var(--hairline); }
#leads li:last-child { padding-bottom: 0; }
#leads .who { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-md); }
#leads .who strong { min-width: 0; font: 600 15px/1.3 var(--font); overflow-wrap: anywhere; }
#leads time { flex: none; color: var(--faint); font: 400 13px/1.5 var(--font); }
#leads .reach { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 var(--space-md); margin-top: var(--space-xs); }
#leads .reach a { display: inline-flex; align-items: center; min-width: 0; min-height: 44px; overflow-wrap: anywhere; }
#leads .reach button { flex: none; width: auto; min-height: 44px; margin: 0 0 0 auto; padding: 0 18px; font-size: 14px; }
#leads .message { margin: var(--space-xs) 0 var(--space-sm); white-space: pre-line; overflow-wrap: anywhere; }
#leads .unsent { margin-top: var(--space-xs); }
`;

type PhotographerStripProps = { token: string; name: string; logo: LookLogo | null; website: Website | null; takesBookings: boolean };

export function PhotographerStrip({ token, name, logo, website, takesBookings }: PhotographerStripProps) {
  return (
    <div id="book">
      <p>
        {logo === null ? null : (
          <span class="studio-logo">
            <img src={logo.src} width={logo.width} height={logo.height} alt="" />
          </span>
        )}
        <strong>{name}</strong> Your photographer
        {website === null ? null : (
          <a class="website" href={website.href} target="_blank" rel="noopener noreferrer nofollow">
            {website.host}
          </a>
        )}
      </p>
      {takesBookings ? <BookButton token={token} name={name} /> : null}
    </div>
  );
}

function BookButton({ token, name }: { token: string; name: string }) {
  return (
    <>
      <button type="button" id="book-open" class="secondary" aria-haspopup="dialog" aria-label={`Book ${name}`}>
        Book
      </button>
      <BookSheet token={token} name={name} />
      <script type="module" src={clientScriptUrl("book")} />
    </>
  );
}

function BookSheet({ token, name }: { token: string; name: string }) {
  return (
    <dialog id="book-sheet" class="sheet" aria-labelledby="book-title">
      <SheetHeader>
        <h2 id="book-title">Book {name}</h2>
      </SheetHeader>
      <form id="book-form" method="post" action={`/e/${token}/book`} novalidate>
        <p class="hint">Your details go to {name} by email. Other guests don’t see them.</p>
        <label>
          Your name <input type="text" name="name" maxlength={GUEST_NAME_MAX} required autocomplete="off" autocapitalize="words" enterkeyhint="next" />
        </label>
        <label>
          Email or phone <input type="text" name="contact" inputmode="email" maxlength={CONTACT_MAX} required autocomplete="off" autocapitalize="off" spellcheck={false} enterkeyhint="next" />
        </label>
        <label>
          Message (optional) <textarea name="message" rows={3} maxlength={MESSAGE_MAX} autocomplete="off" placeholder="What’s the occasion, and when?"></textarea>
        </label>
        <p id="book-error" class="error" role="alert"></p>
        <button type="submit">Send</button>
        <p class="kept">
          We delete our copy with this event.{" "}
          <a href="/privacy#booking" target="_blank" rel="noopener">
            Privacy
          </a>
        </p>
      </form>
      <div id="book-sent" tabindex={-1} hidden>
        <p>
          Sent. {name} can now reach you at <b id="book-contact"></b>.
        </p>
        <button type="button" class="secondary cancel">
          Done
        </button>
      </div>
    </dialog>
  );
}

export function bookingSetting(booking: Booking): Setting {
  return {
    sheet: "booking-sheet",
    icon: MAIL_ICON,
    title: SETTING_TITLE,
    hint: "Let guests ask to book you, right from the gallery.",
    value: booking.kind === "shown" ? "On" : "Off",
    edit: { in: "more", group: "event" },
  };
}

export function BookingSheet({ event, booking }: { event: OwnedEvent; booking: Booking }) {
  const isShown = booking.kind === "shown";
  const suggestedName = booking.name ?? event.site_theme?.theme.appName ?? "";
  return (
    <dialog id="booking-sheet" class="sheet" aria-labelledby="booking-sheet-title">
      <SheetHeader>
        <h2 id="booking-sheet-title">{SETTING_TITLE}</h2>
      </SheetHeader>
      <p class="note">Guests see your business name above the photos with a Book button. They leave a name, an email address or phone number, and a message.</p>
      <form method="post" action={`/host/events/${event.id}/booking`} class="booking">
        {event.brand ? (
          <p class="note">
            Guests see the name {event.brand.name}.
            <br />
            <a href={brandPagePath(event.id)}>Change it in your brand</a>
          </p>
        ) : (
          <label>
            Business name <input type="text" name="booking_name" value={suggestedName} maxlength={BUSINESS_NAME_MAX} required autocomplete="off" autocapitalize="words" enterkeyhint="done" />
          </label>
        )}
        {isShown && event.brand ? null : (
          <button type="submit" name="show" value="1">
            {isShown ? "Save name" : "Show the button"}
          </button>
        )}
        {isShown ? (
          <button type="submit" name="show" value="0" class="secondary" formnovalidate>
            Hide the button
          </button>
        ) : null}
      </form>
      <p class="note">We email you each request. They’re also listed on this event’s Share page until the event is deleted on {formatEventDate(expiryDate(event))}. {event.brand ? "Your next event starts with the same choice." : "Your next event starts with the same name and choice."}</p>
    </dialog>
  );
}

function deleteSheetId(lead: Lead): string {
  return `delete-lead-${lead.id}`;
}

function LeadItem({ lead }: { lead: Lead }) {
  const day = new Date(lead.createdAt).toISOString().slice(0, 10);
  return (
    <li>
      <div class="who">
        <strong>{lead.name}</strong>
        <time datetime={day}>{formatEventDate(day)}</time>
      </div>
      {lead.message === null ? null : <p class="message">{lead.message}</p>}
      {lead.isEmailed ? null : <p class="unsent">Not emailed yet, so this is the only copy.</p>}
      <div class="reach">
        <a href={contactLink(lead.contact)}>{contactText(lead.contact)}</a>
        <button type="button" class="danger" data-sheet={deleteSheetId(lead)} aria-label={`Delete the request from ${lead.name}`}>
          Delete
        </button>
      </div>
    </li>
  );
}

export function LeadsCard({ event, leads, listed }: { event: OwnedEvent; leads: Lead[]; listed: number }) {
  const emailed = event.site_id === null ? "We email you each one too." : "We email each one to the event’s host too.";
  const isFull = leads.length === listed;
  return (
    <div class="card" id="leads">
      <h2>Booking requests ({formatCount(leads.length)})</h2>
      <p class="note">
        {emailed} This list is deleted with the event on {formatEventDate(expiryDate(event))}.{isFull ? ` It shows the newest ${formatCount(listed)}.` : ""}
      </p>
      <ul>
        {leads.map((lead) => (
          <LeadItem lead={lead} />
        ))}
      </ul>
    </div>
  );
}

export function DeleteLeadSheet({ eventId, lead }: { eventId: number; lead: Lead }) {
  const id = deleteSheetId(lead);
  return (
    <dialog id={id} class="sheet" aria-labelledby={`${id}-title`} aria-describedby={`${id}-note`}>
      <SheetHeader>
        <h2 id={`${id}-title`}>Delete the request from {lead.name}?</h2>
      </SheetHeader>
      <p id={`${id}-note`} class="note">
        It’s removed from this page for good. An email we sent about it stays in your inbox.
      </p>
      <form method="post" action={`/host/events/${eventId}/leads/${lead.id}/delete`}>
        <button type="submit" class="danger">
          Delete request
        </button>
      </form>
      <button type="button" class="secondary cancel" autofocus>
        Cancel
      </button>
    </dialog>
  );
}
