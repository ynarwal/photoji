import { HOST_MANIFEST_PATH, installHead, raw } from "../../core/html";
import { clientScriptUrl } from "../../core/client-scripts";
import { Layout, renderPage, SheetHeader } from "../../core/layout";
import { AppBar, BACK_TO_EVENTS, HOST_THEME_COLOUR, HostMain } from "../../core/host-layout";
import { FREE_LIMIT_CSS, FreeLimitCard, type FreeLimit } from "./free-limit";

export const EVENT_NAME_MAX = 200;

const NEW_EVENT_CSS = `
form.card > label:first-child { margin-top: 0; }
form.card button[type="submit"] { width: 100%; min-height: 52px; margin: var(--space-lg) 0 0; border-radius: var(--radius-button); font: 600 17px/1.2 var(--font); }
form.card button[type="submit"] + button[type="submit"] { margin-top: var(--space-md); }
form.card input { max-width: none; }
${FREE_LIMIT_CSS}`;

export type NewEventField = "name" | "date" | "end_date" | "site" | "prepaid";
type NewEventValues = { name: string; date: string; endDate: string; site: string; guestsCanAdd: boolean };
export type NewEventForm = { error: string; field: NewEventField; values: NewEventValues; sites: Company[]; limit: FreeLimit | null };

function NewEventPage({ error, field, values, sites, limit }: NewEventForm) {
  const nameError = error && field === "name" ? error : "";
  const dateError = error && field === "date" ? error : "";
  const endDateError = error && field === "end_date" ? error : "";
  const siteError = error && field === "site" ? error : "";
  const prepaidError = error && field === "prepaid" ? error : "";
  return (
    <Layout title="New event" head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} css={NEW_EVENT_CSS} bodyClass="host">
      <AppBar title="New event" back={BACK_TO_EVENTS} />
      <HostMain>
        {limit ? <FreeLimitCard limit={limit} isInCompany={sites.length > 0} /> : null}
        <form method="post" action="/host" class="card">
          <label>
            Event name{" "}
            <input
              type="text"
              name="name"
              autofocus={limit === null && (!error || field === "name")}
              enterkeyhint="next"
              autocapitalize="words"
              value={values.name}
              maxlength={EVENT_NAME_MAX}
              required
              autocomplete="off"
              aria-invalid={nameError ? "true" : undefined}
              aria-describedby={nameError ? "name-error" : undefined}
            />
          </label>
          {nameError ? (
            <p id="name-error" class="field-error" role="alert">
              {nameError}
            </p>
          ) : null}
          <label>
            Date{" "}
            <input
              type="date"
              name="date"
              value={values.date}
              autofocus={field === "date" && !!error}
              required
              autocomplete="off"
              aria-invalid={dateError ? "true" : undefined}
              aria-describedby={dateError ? "date-error" : undefined}
            />
          </label>
          {dateError ? (
            <p id="date-error" class="field-error" role="alert">
              {dateError}
            </p>
          ) : null}
          <label>
            Ends on (optional){" "}
            <input
              type="date"
              name="end_date"
              value={values.endDate}
              autofocus={field === "end_date" && !!error}
              autocomplete="off"
              aria-invalid={endDateError ? "true" : undefined}
              aria-describedby={endDateError ? "end-date-error" : undefined}
            />
          </label>
          {endDateError ? (
            <p id="end-date-error" class="field-error" role="alert">
              {endDateError}
            </p>
          ) : null}
          <SiteChoice sites={sites} selected={values.site} hasError={!!siteError} />
          {siteError ? (
            <p id="site-error" class="field-error" role="alert">
              {siteError}
            </p>
          ) : null}
          <GuestUploadsSwitch isOn={values.guestsCanAdd} />
          {prepaidError ? (
            <p class="field-error" role="alert">
              {prepaidError}
            </p>
          ) : null}
          <CreateButtons prepaidLeft={limit?.prepaidLeft ?? 0} />
        </form>
      </HostMain>
      <script type="module" src={clientScriptUrl("new-event")} />
    </Layout>
  );
}

type NewEventOptions = Partial<NewEventForm> & { status?: number };

export function newEventPage({ error = "", field = "name", values, sites = [], limit = null, status = 200 }: NewEventOptions = {}): Promise<Response> {
  const shown = values ?? { name: "", date: "", endDate: "", site: firstChoice(sites), guestsCanAdd: false };
  return renderPage(<NewEventPage error={error} field={field} values={shown} sites={sites} limit={limit} />, status);
}

export const PERSONAL = "personal";

export type Company = { id: number; name: string };

function firstChoice(sites: Company[]): string {
  const first = sites[0];
  return first ? String(first.id) : PERSONAL;
}

// Shown only to a member of a company. A host in no company sends no choice, which makes a personal event.
function SiteChoice({ sites, selected, hasError = false }: { sites: Company[]; selected: string; hasError?: boolean }) {
  if (sites.length === 0) return null;
  return (
    <fieldset class="mode" aria-describedby={hasError ? "site-error" : undefined}>
      <legend>Whose event is it?</legend>
      {sites.map((site) => (
        <label>
          <input type="radio" name="site" value={String(site.id)} checked={selected === String(site.id)} /> {site.name}
          <span class="note">Every member of {site.name} can manage it.</span>
        </label>
      ))}
      <label>
        <input type="radio" name="site" value={PERSONAL} checked={selected === PERSONAL} /> Personal
        <span class="note">Only you can manage it.</span>
      </label>
    </fieldset>
  );
}

function CreateButtons({ prepaidLeft }: { prepaidLeft: number }) {
  if (prepaidLeft === 0) return <button type="submit">Create event</button>;
  return (
    <>
      <button type="submit" class="secondary">Create event</button>
      <button type="submit" name="pay" value="prepaid">{prepaidLeft === 1 ? "Create with your last prepaid event" : `Create with 1 of your ${prepaidLeft} prepaid events`}</button>
    </>
  );
}

function GuestUploadsSwitch({ isOn = false }: { isOn?: boolean }) {
  return (
    <div class="guest-uploads">
      <label class="switch-row">
        <span>Let guests add photos</span>
        <input type="checkbox" role="switch" name="mode" value="everyone" checked={isOn} aria-describedby="guest-uploads-note" />
      </label>
      <p id="guest-uploads-note" class="note">Off, only you add photos and guests find the ones they’re in. You can change this later.</p>
    </div>
  );
}

export function NewEventSheet({ sites }: { sites: Company[] }) {
  return (
    <dialog id="new-sheet" class="sheet" aria-labelledby="new-title">
      <form method="post" action="/host">
        <SheetHeader>
          <h2 id="new-title">New event</h2>
        </SheetHeader>
        <p class="new-sheet-hint">You’ll get a link and a QR code to share.</p>
        <label>
          Event name <input type="text" name="name" autocomplete="off" autocapitalize="words" enterkeyhint="next" maxlength={EVENT_NAME_MAX} required />
        </label>
        <label>
          Date <input type="date" name="date" autocomplete="off" required />
        </label>
        <label>
          Ends on (optional) <input type="date" name="end_date" autocomplete="off" />
        </label>
        <SiteChoice sites={sites} selected={firstChoice(sites)} />
        <GuestUploadsSwitch />
        <button type="submit">Create event</button>
        <button type="button" class="secondary cancel">
          Cancel
        </button>
      </form>
    </dialog>
  );
}
