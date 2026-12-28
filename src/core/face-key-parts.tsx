import { clientScriptUrl } from "./client-scripts";
import type { EventRow } from "./event";
import { KEY_FROM_LINK_PREFIX, KEY_IN_HASH } from "./face-key";
import { trusted } from "./html";

const KEEP_LINK_KEY_SCRIPT = trusted(`{
  const keep = () => {
    const key = ${KEY_IN_HASH}.exec(location.hash);
    const event = /^\\/e\\/([0-9a-f]{32})/.exec(location.pathname);
    if (!key || !event) return;
    try {
      localStorage.setItem("${KEY_FROM_LINK_PREFIX}" + event[1], key[1]);
    } catch {
      return;
    }
    const rest = location.hash.slice(1).split("&").filter((part) => !part.startsWith("k=")).join("&");
    history.replaceState(history.state, "", location.pathname + location.search + (rest && "#" + rest));
    document.dispatchEvent(new Event("link-key-kept"));
  };
  keep();
  addEventListener("hashchange", keep);
}`);

export function KeepLinkKey() {
  return <script dangerouslySetInnerHTML={{ __html: KEEP_LINK_KEY_SCRIPT }} />;
}

export type KeyedEvent = Pick<EventRow, "id" | "share_token"> & { face_key_id: string | null };

export function EventLinks({ event, makesKey = false }: { event: KeyedEvent; makesKey?: boolean }) {
  return <script type="module" id="event-links" src={clientScriptUrl("event-links")} data-event={event.id} data-token={event.share_token} data-key-id={event.face_key_id ?? ""} data-makes-key={makesKey ? "1" : undefined} />;
}

export function MissingKeyNote({ className = "note" }: { className?: string }) {
  return (
    <div id="missing-key" class={className} hidden>
      <p>
        <strong>This browser doesn’t have this event’s face search key.</strong> Its links and QR codes still open the event, but guests’ phones take much longer to find their photos. To fix it, copy the event’s link in the browser you set the event up in, and paste it here.
      </p>
      <label for="missing-key-link">The event’s full link</label>
      <input type="text" id="missing-key-link" autocomplete="off" autocapitalize="off" spellcheck={false} />
      <p id="missing-key-status" role="status"></p>
    </div>
  );
}
