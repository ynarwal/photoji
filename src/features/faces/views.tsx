import { clientScriptUrl } from "../../core/client-scripts";
import { SheetHeader } from "../../core/layout";
import type { Setting } from "../../core/setting";
import { FACE_ICON } from "../../icons";

export const FACES_CSS = `
#optin-row { margin-top: var(--space-lg); padding-top: var(--space-md); border-top: 1px solid var(--hairline); color: var(--fg); font: 600 15px/1.25 var(--font); }
#optin-row small { margin-top: var(--space-xs); color: var(--muted); font: 400 13px/1.5 var(--font); opacity: 1; }
#optin-status { margin: var(--space-sm) 0 0; color: var(--muted); font-size: 13px; }
#optin-status:empty { margin: 0; }
.missing-key, #photo-prep { box-sizing: border-box; max-width: 40rem; margin: var(--space-md) auto; padding: var(--space-md); border: 1px solid var(--hairline); border-radius: var(--radius-control); font: 400 15px/1.5 var(--font); }
.missing-key p, #photo-prep p { margin: 0 0 var(--space-sm); }
.missing-key p:last-child, #photo-prep p:last-child { margin-bottom: 0; }
#photo-prep p { font-variant-numeric: tabular-nums; }
#photo-prep button { width: auto; margin: 0; }
#missing-key-status:empty { display: none; }
`;

const TITLE = "Let guests find photos they’re in";
const HINT = "Guests take a selfie to see the photos they’re in.";

export function facesSetting(isOn: boolean): Setting {
  return {
    sheet: "faces-sheet",
    icon: FACE_ICON,
    title: TITLE,
    hint: HINT,
    value: isOn ? "On" : "Off",
    isExtraOn: false,
    edit: { in: "more", group: "guests", switches: [{ path: "faces", field: "faces", title: TITLE, hint: HINT, isOn }] },
  };
}

export function FacesSheet({ eventId, enabled }: { eventId: number; enabled: boolean }) {
  return (
    <dialog id="faces-sheet" class="sheet" aria-labelledby="faces-sheet-title">
      <SheetHeader>
        <h2 id="faces-sheet-title">{TITLE}</h2>
      </SheetHeader>
      <form method="post" action={`/host/events/${eventId}/faces`} class="faces">
        <label class="switch-row">
          <span>{TITLE}</span>
          <input type="checkbox" role="switch" name="faces" value="1" checked={enabled} />
        </label>
        <p class="note">Guests can take a selfie to find photos they’re in. The matching happens on their phone, and the selfie never leaves it. To make the search fast, we store face data from your photos that we cannot read.</p>
        <noscript>
          <button type="submit" class="secondary">
            Save
          </button>
        </noscript>
      </form>
    </dialog>
  );
}

export function OptinSwitch({ token, opted }: { token: string; opted: boolean }) {
  return (
    <>
      <label class="switch-row" id="optin-row" data-token={token}>
        <span>
          Find photos I’m in<small>Your face will be matched in this event’s photos. Optional, and you can turn it off any time.</small>
        </span>
        <input type="checkbox" role="switch" id="optin-switch" checked={opted} />
      </label>
      <p id="optin-status" role="status"></p>
      <script type="module" src={clientScriptUrl("faces")} />
    </>
  );
}

export function PrepareFaces({ eventId, token }: { eventId: number; token: string }) {
  return (
    <>
      <div id="photo-prep" hidden data-event={eventId} data-token={token} data-worker={clientScriptUrl("face-worker")}>
        <p id="photo-prep-status"></p>
        <button type="button" id="photo-prep-start" class="secondary" hidden>
          Get them ready
        </button>
      </div>
      <script type="module" src={clientScriptUrl("prepare-faces")} />
    </>
  );
}
