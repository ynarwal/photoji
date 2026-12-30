import { SLIDESHOW_ICON } from "../../icons";
import { qrSvg, raw } from "../../core/html";
import { originFor } from "../../core/site";
import { SheetHeader } from "../../core/layout";
import type { OwnedEvent } from "../../core/host-session";

function venueScreenNote(event: OwnedEvent): string | null {
  if (event.invite_only === 1) return "This event is invite-only, so that link opens only for invited guests. To run the slideshow yourself, sign in on the venue screen and press Start slideshow there.";
  if (event.protected === 1) return "The venue screen will ask for the event’s password first.";
  return null;
}

export function SlideshowSheet({ event }: { event: OwnedEvent }) {
  const slideshowLink = `${originFor(event)}/e/${event.share_token}/slideshow`;
  const note = venueScreenNote(event);
  return (
    <dialog id="slideshow-sheet" class="sheet" aria-labelledby="slideshow-title">
      <SheetHeader>
        <h2 id="slideshow-title">Slideshow</h2>
      </SheetHeader>
      <a class="action" id="slideshow" href={`/e/${event.share_token}/slideshow`}>
        {raw(SLIDESHOW_ICON)}
        Start slideshow
      </a>
      <div class="slideshow-device" id="slideshow-device" data-qr-link={slideshowLink}>
        <div class="slideshow-qr" role="img" aria-label="QR code for the slideshow">{raw(qrSvg(slideshowLink))}</div>
        <p class="slideshow-text">Or scan to open it on the venue screen: <span class="slideshow-url">{slideshowLink.replace("https://", "")}</span></p>
      </div>
      <div id="slideshow-note">{note ? <p class="note">{note}</p> : null}</div>
    </dialog>
  );
}
