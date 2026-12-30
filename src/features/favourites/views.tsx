import { clientScriptUrl } from "../../core/client-scripts";
import { AppBar, HostMain } from "../../core/host-layout";
import { hostPagePath } from "../../core/host-pages";
import type { OwnedEvent } from "../../core/host-session";
import { formatCount, photoCount, raw } from "../../core/html";
import { Layout } from "../../core/layout";
import { Toast } from "../../core/toast";
import { CHEVRON_ICON } from "../../icons";
import { namesForLightroom, type FileNames } from "./lightroom";

export type Person = { key: string; name: string; photos: number };
export type Favourite = { id: string; fileName: string | null };
export type Favourites = { name: string; photos: Favourite[] };

export const FAVOURITES_CARD_ID = "favourites";

const SHOWN_FIRST = 5;

export const FAVOURITES_CARD_CSS = `
#favourites > .note { margin: 0; color: var(--muted); font: 400 13px/1.5 var(--font); text-wrap: pretty; }
#favourites ul { margin: 0; padding: 0; list-style: none; }
#favourites > .note:not(:empty) + .note:not(:empty), #favourites > ul { margin-top: var(--space-md); }
#favourites li { border-top: 1px solid var(--hairline); }
#favourites li a { display: flex; align-items: center; gap: 12px; min-height: 48px; color: var(--fg); font: 600 15px/1.3 var(--font); text-decoration: none; }
#favourites li strong { flex: 1; min-width: 0; padding: var(--space-sm) 0; font-weight: 600; overflow-wrap: anywhere; }
#favourites li span { flex: none; color: var(--muted); font: 400 13px/1.5 var(--font); font-variant-numeric: tabular-nums; }
#favourites .chevron { flex: none; width: 16px; height: 16px; color: var(--faint); }
#favourites details { border-top: 1px solid var(--hairline); }
#favourites summary { display: flex; align-items: center; min-height: 48px; color: var(--fg); font: 600 14px/1.3 var(--font); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; list-style: none; }
#favourites summary::-webkit-details-marker { display: none; }
#favourites details[open] .closed, #favourites details:not([open]) .opened { display: none; }
#favourites :is(a, summary):focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; border-radius: 4px; }
`;

const FAVOURITES_PAGE_CSS = `
.appbar .dateline { grid-row: 3; grid-column: 1 / -1; margin: 0; color: var(--muted); font: 400 15px/1.45 var(--font); }
#file-names { margin: 0 0 var(--space-lg); }
#file-names button { display: block; width: 100%; max-width: 380px; min-height: 52px; margin: 0; }
#file-names p { max-width: 40rem; margin: var(--space-md) 0 0; color: var(--muted); font: 400 15px/1.5 var(--font); overflow-wrap: anywhere; text-wrap: pretty; }
#file-names p:first-child { margin-top: 0; }
#file-names textarea { display: block; box-sizing: border-box; width: 100%; max-width: 40rem; min-height: 120px; margin: var(--space-md) 0 0; font: 400 16px/1.5 var(--mono); }
#file-names textarea[hidden] { display: none; }
.liked { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: var(--space-md) var(--space-sm); margin: 0; padding: 0; list-style: none; }
.liked img { display: block; width: 100%; aspect-ratio: 1; border-radius: 4px; background: var(--line); object-fit: cover; }
.liked span { display: block; margin-top: var(--space-xs); color: var(--muted); font: 400 12px/1.4 var(--font); overflow-wrap: anywhere; }
`;

function PersonRow({ eventId, person }: { eventId: number; person: Person }) {
  return (
    <li>
      <a href={`/host/events/${eventId}/favourites/${person.key}`}>
        <strong>{person.name}</strong> <span>{photoCount(person.photos)}</span>
        {raw(CHEVRON_ICON)}
      </a>
    </li>
  );
}

export function People({ eventId, people, listed }: { eventId: number; people: Person[]; listed: number }) {
  const first = people.slice(0, SHOWN_FIRST);
  const rest = people.slice(SHOWN_FIRST);
  const showRest = people.length === listed ? `Show the first ${formatCount(listed)}` : `Show all ${formatCount(people.length)}`;
  return (
    <>
      <ul>
        {first.map((person) => (
          <PersonRow eventId={eventId} person={person} />
        ))}
      </ul>
      {rest.length === 0 ? null : (
        <details>
          <summary>
            <span class="closed">{showRest}</span>
            <span class="opened">Show fewer</span>
          </summary>
          <ul>
            {rest.map((person) => (
              <PersonRow eventId={eventId} person={person} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

// With likes off the card stays hidden until its script finds picks from before.
export function FavouritesCard({ event }: { event: OwnedEvent }) {
  const canLike = event.likes_enabled === 1;
  return (
    <div class="card" id={FAVOURITES_CARD_ID} data-event-id={event.id} hidden={!canLike}>
      <h2>Favourites</h2>
      {canLike ? (
        <p class="note">Ask your client to tap the heart on the photos they want. You’ll see their picks here, with file names for Lightroom.</p>
      ) : (
        <p class="note">
          Likes are off, so nobody can add more. <a href={hostPagePath(event.id, "settings")}>Switch them on in More options</a>.
        </p>
      )}
      <p class="note" id="favourites-status" role="status"></p>
      <script type="module" src={clientScriptUrl("favourites-card")} />
    </div>
  );
}

function cannotSearchSentence(names: string[]): string {
  const reason = "because of a space or symbol in";
  return names.length === 1
    ? `Lightroom can’t search for 1 file name, ${reason} it, so it isn’t copied: ${names[0]}`
    : `Lightroom can’t search for ${formatCount(names.length)} file names, ${reason} them, so they aren’t copied: ${names.join(", ")}`;
}

function missingSentence(missing: number): string {
  return missing === 1
    ? "1 photo has no file name to copy. A guest added it, or it was added before we kept file names."
    : `${formatCount(missing)} photos have no file name to copy. Guests added them, or they were added before we kept file names.`;
}

function FileNamesToCopy({ names }: { names: FileNames }) {
  return (
    <section id="file-names">
      {names.copied === 0 ? null : (
        <>
          <button type="button" id="copy-names" data-copied={`Copied ${formatCount(names.copied)} file ${names.copied === 1 ? "name" : "names"}`}>
            Copy file names
          </button>
          <textarea id="names" aria-label="File names" autocomplete="off" readonly hidden>
            {names.copyText}
          </textarea>
          <p>In Lightroom Classic, open this shoot’s folder, then the Library Filter above the photos. Choose Text, Filename and Contains (not Contains All), then paste.</p>
        </>
      )}
      {names.cannotSearch.length === 0 ? null : <p>{cannotSearchSentence(names.cannotSearch)}</p>}
      {names.missing === 0 ? null : <p>{missingSentence(names.missing)}</p>}
    </section>
  );
}

export function FavouritesPage({ event, favourites }: { event: OwnedEvent; favourites: Favourites }) {
  const { name, photos } = favourites;
  const title = `Liked by ${name}`;
  return (
    <Layout title={`${title} · ${event.name}`} css={FAVOURITES_PAGE_CSS} bodyClass="host">
      <AppBar title={title} back={{ href: `${hostPagePath(event.id, "share")}#${FAVOURITES_CARD_ID}`, label: event.name }} dateline={photoCount(photos.length)} />
      <HostMain>
        <FileNamesToCopy names={namesForLightroom(photos.map((photo) => photo.fileName))} />
        <ul class="liked">
          {photos.map((photo) => (
            <li>
              <img src={`/e/${event.share_token}/photos/${photo.id}/thumb`} alt="" loading="lazy" decoding="async" />
              <span>{photo.fileName ?? "No file name"}</span>
            </li>
          ))}
        </ul>
        <Toast />
      </HostMain>
      <script type="module" src={clientScriptUrl("favourites")} />
    </Layout>
  );
}
