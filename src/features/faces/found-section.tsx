import { clientScriptUrl } from "../../core/client-scripts";
import type { EventRow } from "../../core/event";
import { raw, trusted } from "../../core/html";
import { SheetHeader } from "../../core/layout";
import { slug } from "../../core/photos";
import { FACE_ICON } from "../../icons";

export const FACES_TAB_CSS = `
#found { display: none; }
body.found-open #found { display: block; max-width: calc(var(--photos) + 2 * var(--space-md)); margin: 0 auto; padding: var(--space-md) var(--space-md) var(--space-xl); }
body.found-open :is(#roll, #empty, #empty-mine, #chips, #highlights-note, #new-photos, #digest-open, #filter-btn, #select-toggle, .welcome) { display: none; }
body.photos-first.found-open #download-all, body.no-face-search #found-tab { display: none; }
body.photos-first.found-open #found:has(#found-start:not([hidden])) ~ #create-event { display: none; }
#found h2 { margin: 0; font: 600 20px/1.25 var(--font); letter-spacing: -0.01em; text-wrap: balance; }
#found h2:focus { outline: none; }
#found h2:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
#found p { max-width: 36rem; margin: var(--space-sm) 0 var(--space-md); color: var(--muted); line-height: 1.6; text-wrap: pretty; }
#found button { width: auto; margin: 0; }
#found-start.first { max-width: 24rem; margin: 0 auto; padding-top: var(--space-xl); text-align: center; }
#found-start.first > svg { width: 28px; height: 28px; color: var(--faint); }
#found-start.first h2 { margin-top: var(--space-sm); font: 300 40px/1.04 var(--font-display); letter-spacing: normal; }
#found-start.first p { margin: var(--space-sm) auto 0; font-size: 17px; line-height: 1.5; text-wrap: balance; }
#found-start.first #found-begin { width: 100%; margin-top: var(--space-lg); min-height: 52px; font-size: 17px; }
#found-start.first .size { margin: var(--space-sm) auto 0; color: var(--faint); font-size: 13px; }
#found .text-link { min-height: 44px; padding: 0; border: 0; background: none; box-shadow: none; color: var(--fg); font: 600 15px/1.3 var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-underline-offset: 3px; }
#found-start.first .text-link { margin-top: var(--space-md); }
@media (max-height: 700px) { #found-start.first { padding-top: var(--space-sm); } #found-start.first > svg { display: none; } #found-start.first h2 { margin-top: 0; } }
#found #found-progress { margin: var(--space-xs) 0 0; font-variant-numeric: tabular-nums; }
#found #found-progress:empty { display: none; }
#found-bar { display: block; width: 100%; height: 2px; margin-top: var(--space-sm); border: 0; appearance: none; background: var(--line); }
#found-bar::-webkit-progress-bar { background: var(--line); }
#found-bar::-webkit-progress-value { background: var(--fg); transition: width var(--dur-base) var(--ease); }
#found-bar::-moz-progress-bar { background: var(--fg); }
@media (prefers-reduced-motion: reduce) { #found-bar::-webkit-progress-value { transition: none; } }
#found #found-new { margin: var(--space-xs) 0 0; color: var(--fg); font-weight: 600; }
#found-announce { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
#found-keep { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin-top: var(--space-md); }
#found-download { margin: 0; }
#found-keep button { font-variant-numeric: tabular-nums; }
#found #found-keep-hint { flex: 1 0 100%; margin: 0; font-size: 13px; line-height: 1.5; }
#found-none { margin: var(--space-md) 0 var(--space-lg); }
#found-none:not([hidden]) ~ .found-actions #found-again { display: none; }
#found-more { margin-top: var(--space-lg); }
#found-more p { margin-bottom: var(--space-sm); }
#found .found-actions { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin-top: var(--space-lg); }
#found-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; margin: var(--space-md) calc(-1 * var(--space-md)) 0; }
#found-grid:empty { display: none; }
@media (min-width: 600px) { #found-grid { grid-template-columns: repeat(4, 1fr); } }
#found-grid figure { min-width: 0; aspect-ratio: 1; background: var(--line); }
#found-grid figure > :not(button.open) { display: none; }
#selfie-sheet .note { color: var(--muted); font-size: 13px; line-height: 1.5; }
#selfie-status { color: var(--fg); font-weight: 600; }
#selfie-status:empty { display: none; }
@media (hover: hover) and (pointer: fine) { #selfie-choose { display: none; } }
`;

export function FacesTab({ isOpen }: { isOpen: boolean }) {
  return (
    <button type="button" class="tab" id="found-tab" aria-pressed={String(isOpen)} aria-controls="found">
      Photos I’m in
    </button>
  );
}

// The page of a guest with no name yet has this in place of the section, and its script brings the tab once they give one.
export function FacesAfterName({ token }: { token: string }) {
  return <script type="module" id="found-later" data-token={token} src={clientScriptUrl("found-after-name")} />;
}

const OPEN_FROM_HASH = trusted('if (location.hash === "#found") document.body.classList.add("found-open");');

const OPEN_OWN_PHOTOS = trusted(`{
  const { classList } = document.body;
  const hasPhotos = document.currentScript.dataset.photos === "true";
  const isPlainLink = /^(#k=.*)?$/.test(location.hash) && !/[?&](by|mine|sort)=/.test(location.search);
  const canLook = ["Worker", "WebAssembly", "OffscreenCanvas"].every((name) => name in window);
  classList.add(canLook ? "photos-first" : "no-face-search");
  if (canLook && (location.hash === "#found" || (isPlainLink && hasPhotos))) classList.add("found-open");
}`);

export function OpenOwnPhotos({ hasPhotos }: { hasPhotos: boolean }) {
  return <script data-photos={String(hasPhotos)} dangerouslySetInnerHTML={{ __html: OPEN_OWN_PHOTOS }} />;
}

// Where the tab isn't shown, nothing the phone kept for this event stays. The database name matches storeName in client/_photos-im-in.ts.
const FORGET_FACES = trusted('try { indexedDB.deleteDatabase("photos-im-in-" + document.currentScript.dataset.event); } catch {}');

export function ForgetFaces({ eventId }: { eventId: number }) {
  return <script data-event={eventId} dangerouslySetInnerHTML={{ __html: FORGET_FACES }} />;
}

type FacesEvent = Pick<EventRow, "id" | "name" | "share_token">;
type SectionProps = { event: FacesEvent; opted: boolean; isFirst: boolean };

function FirstStart({ opted }: { opted: boolean }) {
  return (
    <div id="found-start" class="first" hidden={opted}>
      {raw(FACE_ICON)}
      <h2 tabindex={-1}>Find your photos</h2>
      <p>Take a selfie, and your phone picks out the photos you’re in.</p>
      <p>The selfie never leaves your phone.</p>
      <button type="button" id="found-begin">
        Take a selfie
      </button>
      <p class="size">The first time downloads about 15 MB.</p>
      <button type="button" class="text-link" data-gallery>
        Browse the gallery
      </button>
    </div>
  );
}

function TabStart({ opted }: { opted: boolean }) {
  return (
    <div id="found-start" hidden={opted}>
      <h2 tabindex={-1}>Photos I’m in</h2>
      <p>Take a selfie, and your phone finds the photos you’re in.</p>
      <button type="button" id="found-begin">
        Take a selfie
      </button>
    </div>
  );
}

function KeepFound({ event }: { event: FacesEvent }) {
  return (
    <div id="found-keep" hidden>
      <form id="found-download" method="post" action={`/e/${event.share_token}/photos.zip`} data-zip={`${slug(event.name, "event")}.zip`}>
        <input type="hidden" name="ids" id="found-ids" />
        <button type="submit" id="found-download-button">
          Download
        </button>
      </form>
      <button type="button" id="found-share" class="secondary" hidden>
        Share
      </button>
      <p id="found-keep-hint" hidden></p>
    </div>
  );
}

function NoneFound() {
  return (
    <div id="found-none" hidden>
      <p id="found-none-why">None of the photos look like you. Try another selfie in good light, facing the camera.</p>
      <p>More photos may still be on their way, so come back later. This phone remembers you, so you won’t need another selfie then.</p>
      <div class="found-actions">
        <button type="button" id="found-retry">
          Try another selfie
        </button>
        <button type="button" class="secondary" data-gallery>
          Browse the gallery
        </button>
      </div>
    </div>
  );
}

function SelfieSheet({ isFirst }: { isFirst: boolean }) {
  return (
    <dialog id="selfie-sheet" class="sheet" aria-labelledby="selfie-sheet-title">
      <SheetHeader>
        <h2 id="selfie-sheet-title">Find photos you’re in</h2>
      </SheetHeader>
      <p>Take a selfie to find your photos. Your phone does the matching. Your selfie isn’t uploaded or shared.</p>
      <p class="note">The first time downloads about 15 MB, so wifi is best.</p>
      <p id="selfie-status" role="status"></p>
      <button type="button" id="selfie-take">
        Take a selfie
      </button>
      <button type="button" id="selfie-choose" class="secondary">
        Use a picture of you
      </button>
      {isFirst ? (
        <button type="button" id="selfie-gallery" class="secondary">
          Browse the gallery
        </button>
      ) : null}
      <input type="file" id="selfie-input" accept="image/*" capture="user" aria-label="Selfie" hidden />
      <input type="file" id="selfie-picture" accept="image/*" aria-label="Picture of you" hidden />
    </dialog>
  );
}

export function FacesSection({ event, opted, isFirst }: SectionProps) {
  return (
    <>
      {isFirst ? null : <script dangerouslySetInnerHTML={{ __html: OPEN_FROM_HASH }} />}
      <section id="found" aria-label="Photos I’m in" data-token={event.share_token} data-event={event.id} data-opted={String(opted)} data-first={isFirst ? "1" : undefined} data-worker={clientScriptUrl("face-worker")}>
        {isFirst ? <FirstStart opted={opted} /> : <TabStart opted={opted} />}
        <div id="found-results" hidden>
          <h2 id="found-title" tabindex={-1}>
            Photos I’m in
          </h2>
          <p id="found-new" hidden></p>
          <p id="found-progress"></p>
          <progress id="found-bar" aria-hidden="true" value="0" max="1" hidden></progress>
          <p id="found-slow" hidden></p>
          <p id="found-announce" role="status"></p>
          <KeepFound event={event} />
          <div id="found-grid"></div>
          <NoneFound />
          <p>Your phone can miss a photo you’re in, or show one you’re not.</p>
          <div id="found-more" hidden>
            <p>Wear glasses some of the time? Add a second selfie, with or without them, so both looks are found.</p>
            <button type="button" id="found-add" class="secondary">
              Add another selfie
            </button>
          </div>
          <div class="found-actions">
            <button type="button" id="found-again" class="secondary">
              Take a new selfie
            </button>
            <button type="button" id="found-off" class="secondary">
              Turn off
            </button>
          </div>
        </div>
      </section>
      <SelfieSheet isFirst={isFirst} />
      <script type="module" src={clientScriptUrl("photos-im-in")} />
    </>
  );
}

export function FacesTabParts(section: SectionProps) {
  return (
    <>
      <FacesTab isOpen={false} />
      <FacesSection {...section} />
    </>
  );
}
