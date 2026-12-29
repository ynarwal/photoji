import { clientScriptUrl } from "../../core/client-scripts";
import type { EventRow } from "../../core/event";
import { raw, styleText, trusted } from "../../core/html";
import { SheetHeader } from "../../core/layout";
import { slug } from "../../core/photos";
import { CROWD } from "../../drawn/crowd";
import { drawingUrl } from "../../drawn/files";
import { loopMark } from "../../drawn/loop";
import { LOOKING_CSS } from "./found-styles";

const AROUND_YOU = loopMark({ on: { width: 216, height: 136 }, around: { x: 108, y: 68, width: 204, height: 124 }, thickness: 11, shape: 1 });
const AROUND_SELFIE = loopMark({ on: { width: 300, height: 326 }, around: { x: 150, y: 163, width: 290, height: 316 }, thickness: 8, shape: 2 });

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
  const isPlainLink = location.hash === "" && !/[?&](by|mine|sort)=/.test(location.search);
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
      <h2 tabindex={-1}>Find your photos</h2>
      <img class="crowd" src={drawingUrl("crowd")} alt="" width={CROWD.width} height={CROWD.height} loading={opted ? "lazy" : "eager"} decoding="async" fetchpriority={opted ? "low" : "high"} />
      <p>Take a selfie, and your phone picks out the photos you’re in. The selfie never leaves your phone.</p>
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
      <div class="keep-buttons">
        <form id="found-download" method="post" action={`/e/${event.share_token}/photos.zip`} data-zip={`${slug(event.name, "event")}.zip`}>
          <input type="hidden" name="ids" id="found-ids" />
          <button type="submit" id="found-download-button">
            Download
          </button>
        </form>
        <button type="button" id="found-share" class="secondary" hidden>
          Share
        </button>
      </div>
      <p id="found-keep-hint" hidden></p>
    </div>
  );
}

function NoneFound() {
  return (
    <div id="found-none" hidden>
      <p id="found-none-why">You may still be in some. The search misses people, most often when they look away or stand far back. Try another selfie in good light, facing the camera, or look through all the photos.</p>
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
      <style dangerouslySetInnerHTML={{ __html: styleText(LOOKING_CSS) }} />
      <div id="looking">
        <div class="frame">
          <img id="looking-selfie" alt="" decoding="async" />
          {raw(AROUND_SELFIE)}
        </div>
        <p>Looking for you…</p>
      </div>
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
          <p id="found-here" hidden>
            There <span class="you">you{raw(AROUND_YOU)}</span> are.
          </p>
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
          <p class="may-miss">Your phone can miss a photo you’re in, or show one you’re not.</p>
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
