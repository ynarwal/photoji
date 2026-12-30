import { brandFileUrl, BUSINESS_NAME_MAX, colourNote, parseColour, parseWebsite, PLAIN_COLOUR, type Brand } from "../../core/brand";
import { clientScriptUrl } from "../../core/client-scripts";
import { AppBar, BACK_TO_EVENTS, HostMain } from "../../core/host-layout";
import { brandPagePath, hostPagePath } from "../../core/host-pages";
import type { OwnedEvent } from "../../core/host-session";
import { raw } from "../../core/html";
import { Layout, renderPage } from "../../core/layout";
import { CROWD } from "../../drawn/crowd";
import { drawingUrl } from "../../drawn/files";
import { CHEVRON_ICON, PEN_ICON } from "../../icons";
import { valuesOf, type BrandField, type BrandRefusal, type BrandValues } from "./form";
import { MODES, previewStyle, type Mode } from "./preview";
import { BRAND_CSS } from "./styles";

export const BRAND_LINK_CSS = `
a.setting-row { text-decoration: none; }
`;

const MODE_NAMES: Record<Mode, string> = { light: "On a light screen", dark: "On a dark screen" };
const NOTICE_WORDS = {
  saved: "Saved. All your events show it now.",
  removed: "Your brand is removed, and its files are deleted. Your events have the usual look again.",
} as const;

export type BrandNotice = keyof typeof NOTICE_WORDS;
export type BrandPageProps = {
  brand: Brand | null;
  typedName: string | null;
  eventId: number | null;
  notice: BrandNotice | null;
  refused: { values: BrandValues; refusal: BrandRefusal } | null;
};

export function BrandLink({ event }: { event: OwnedEvent }) {
  return (
    <a class="setting-row" href={brandPagePath(event.id)}>
      {raw(PEN_ICON)}
      <span class="about">
        <span class="title">Your brand</span>
        <span class="hint">{event.brand ? `${event.brand.name}, on all your events.` : "Your name and look, on all your events."}</span>
      </span>
      {raw(CHEVRON_ICON)}
    </a>
  );
}

export function brandPage(props: BrandPageProps, status = 200): Promise<Response> {
  return renderPage(<BrandPage {...props} />, status);
}

type PreviewProps = { mode: Mode; name: string; colour: string | null; website: string; logoUrl: string | null };

function Preview({ mode, name, colour, website, logoUrl }: PreviewProps) {
  return (
    <figure class="preview" data-mode={mode}>
      <div class="screen" style={previewStyle(colour, mode)} role="img" aria-label={`Your gallery, ${MODE_NAMES[mode].toLowerCase()}`}>
        <div class="top">
          <img alt="" src={logoUrl ?? undefined} hidden={logoUrl === null} />
          <small class="from">
            Photos from <strong class="shown-name">{name || "Your name"}</strong>
          </small>
          <small class="shown-website">{website}</small>
          <b>Summer party</b>
          <small>Sat 12 Jun · 128 photos</small>
        </div>
        <div class="find">
          <b>Find your photos</b>
          <img alt="" src={drawingUrl("crowd")} width={CROWD.width} height={CROWD.height} />
          <em>Take a selfie</em>
        </div>
      </div>
      <figcaption>{MODE_NAMES[mode]}</figcaption>
    </figure>
  );
}

function FieldError({ field, refusal }: { field: BrandField; refusal: BrandRefusal | null }) {
  const isRefused = refusal?.field === field;
  return (
    <p id={`${field}-error`} class="field-error" role="alert" hidden={!isRefused}>
      {isRefused ? refusal.error : ""}
    </p>
  );
}

function invalid(field: BrandField, refusal: BrandRefusal | null): { "aria-invalid"?: "true" } {
  return refusal?.field === field ? { "aria-invalid": "true" } : {};
}

function LogoField({ logoUrl, refusal }: { logoUrl: string | null; refusal: BrandRefusal | null }) {
  return (
    <div class="field">
      <label for="logo-pick">Logo (optional)</label>
      <p class="note" id="logo-hint">
        PNG, JPEG or WebP. We put a see-through logo on white or black, so it shows on every screen.
      </p>
      <img id="logo-now" alt="Your logo" src={logoUrl ?? undefined} hidden={logoUrl === null} />
      <input id="logo-pick" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="logo-hint logo-error" disabled />
      <input type="file" name="logo" hidden aria-label="Logo file" tabindex={-1} />
      <input type="file" name="card" hidden aria-label="Link picture file" tabindex={-1} />
      <FieldError field="logo" refusal={refusal} />
      {logoUrl === null ? null : (
        <label class="remove">
          <input type="checkbox" id="logo-remove" name="logo-remove" /> Remove the logo
        </label>
      )}
    </div>
  );
}

function ColourField({ colour, refusal }: { colour: string | null; refusal: BrandRefusal | null }) {
  return (
    <div class="field">
      <label for="colour">Colour (optional)</label>
      <p class="note" id="colour-hint">
        For the main button and the line across the top.
      </p>
      <div class="colour-row">
        <input id="colour" type="color" name="colour" autocomplete="off" value={colour ?? PLAIN_COLOUR} aria-describedby="colour-hint colour-note colour-error" {...invalid("colour", refusal)} />
        <button type="button" id="colour-clear" class="secondary" hidden>
          Use no colour
        </button>
      </div>
      <p class="note" id="colour-note" role="status">
        {colourNote(colour)}
      </p>
      <FieldError field="colour" refusal={refusal} />
    </div>
  );
}

function RemoveBrand({ eventId }: { eventId: number | null }) {
  const query = eventId === null ? "" : `?event=${eventId}`;
  return (
    <details class="remove-brand">
      <summary>Remove your brand</summary>
      <p class="note">Your events go back to the usual look, and we delete your logo. Emails you’ve already sent lose the logo too.</p>
      <form method="post" action={`/host/brand/remove${query}`}>
        <button type="submit" class="danger">
          Remove it
        </button>
      </form>
    </details>
  );
}

function BrandPage({ brand, typedName, eventId, notice, refused }: BrandPageProps) {
  const values = refused?.values ?? valuesOf(brand, typedName);
  const refusal = refused?.refusal ?? null;
  const parsedColour = parseColour(values.colour);
  const colour = parsedColour.ok ? parsedColour.value : null;
  const parsedWebsite = parseWebsite(values.website);
  const website = parsedWebsite.ok ? (parsedWebsite.value?.host ?? "") : "";
  const logoUrl = brand?.logo ? brandFileUrl(brand.logo.file) : null;
  const back = eventId === null ? BACK_TO_EVENTS : { href: hostPagePath(eventId, "guest-page"), label: "Back to the event" };
  return (
    <Layout title="Your brand" css={BRAND_CSS} bodyClass="host brand">
      <AppBar title="Your brand" back={back} />
      <HostMain>
        {notice ? (
          <p role="status" id="brand-notice">
            {NOTICE_WORDS[notice]}
          </p>
        ) : null}
        <p class="intro">Set it once. Guests see it on all your events: the gallery, the printed cards and the emails they get.</p>
        <div class="columns">
          <div class="previews">
            {MODES.map((mode) => (
              <Preview mode={mode} name={values.name} colour={colour} website={website} logoUrl={logoUrl} />
            ))}
          </div>
          <div>
            <form id="brand-form" method="post" action={brandPagePath(eventId)} enctype="multipart/form-data">
              <div class="field">
                <label for="name">Business name</label>
                <input id="name" type="text" name="name" value={values.name} maxlength={BUSINESS_NAME_MAX} required autocomplete="off" autocapitalize="words" enterkeyhint="next" aria-describedby="name-error" {...invalid("name", refusal)} />
                <FieldError field="name" refusal={refusal} />
              </div>
              <LogoField logoUrl={logoUrl} refusal={refusal} />
              <ColourField colour={colour} refusal={refusal} />
              <div class="field">
                <label for="website">Website (optional)</label>
                <input id="website" type="text" name="website" value={values.website} maxlength={300} inputmode="url" autocomplete="off" autocapitalize="off" spellcheck={false} placeholder="lenapark.com" enterkeyhint="done" aria-describedby="website-error" {...invalid("website", refusal)} />
                <FieldError field="website" refusal={refusal} />
              </div>
              <button type="submit" id="brand-save">
                Save
              </button>
            </form>
            {brand ? <RemoveBrand eventId={eventId} /> : null}
          </div>
        </div>
      </HostMain>
      <script type="module" src={clientScriptUrl("brand")} />
    </Layout>
  );
}
