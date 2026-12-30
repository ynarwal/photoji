import type { Child } from "hono/jsx";
import { CHEVRON_ICON, COVER_ICON, FILTER_ICON, PEN_ICON } from "../../icons";
import { raw, styleText } from "../../core/html";
import { clientScriptUrl } from "../../core/client-scripts";
import { SheetHeader } from "../../core/layout";
import { hostPagePath } from "../../core/host-pages";
import type { OwnedEvent } from "../../core/host-session";
import { wayUpIn, type HostEventPageParts, type HostEventPageSpots } from "../../core/feature";
import { MORE_OPTIONS, type OnPart, type Setting, type SettingSwitch } from "../../core/setting";
import { CoverSheet } from "./cover-sheet";
import { EDIT_EVENT_CSS } from "./edit-styles";
import { canSetWhoJoins, eventSettings, STATS_WORDS } from "./settings-list";
import { DeleteEventSheet, DetailsSheet, ExtendSheet, JoinSheet, RevokeSheet, WelcomeSheet } from "./settings-sheets";

const MORE_GROUPS = [
  { group: "join", title: "Who gets in" },
  { group: "guests", title: "What guests see" },
  { group: "event", title: "The event" },
] as const;

function EditPart({ sheet, on, isRound }: { sheet: string; on: OnPart; isRound?: boolean }) {
  return (
    <button type="button" class="edit-only edit-part" data-place="part" data-covers={on.covers} data-outlines={on.outlines} data-round={isRound ? "" : undefined} data-sheet={sheet} aria-label={on.label}>
      <span class="edit-pen">{raw(PEN_ICON)}</span>
    </button>
  );
}

function EditOnPage({ setting }: { setting: Setting }) {
  const { edit, sheet, icon } = setting;
  if (edit.in === "part") return <EditPart sheet={sheet} on={edit} />;
  if (edit.in !== "gap") return null;
  return (
    <button type="button" class="edit-only edit-gap" data-place="gap" data-sheet={sheet}>
      {raw(icon)}
      <span class="edit-words">
        <b>{edit.title}</b>
        <small>{edit.hint}</small>
      </span>
    </button>
  );
}

function SwitchRow({ eventId, option }: { eventId: number; option: SettingSwitch }) {
  const id = `edit-${option.path}`;
  return (
    <form method="post" action={`/host/events/${eventId}/${option.path}`}>
      <label class="edit-row switch-row">
        <span class="about">
          <span class="title" id={`${id}-title`}>
            {option.title}
          </span>
          <span class="hint" id={`${id}-hint`}>
            {option.hint}
          </span>
        </span>
        <input type="checkbox" role="switch" name={option.field} value="1" checked={option.isOn} aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`} />
      </label>
    </form>
  );
}

function PageRow({ path, title, hint }: { path: string; title: string; hint: string }) {
  return (
    <a class="edit-row" href={path}>
      <span class="about">
        <span class="title">{title}</span>
        <span class="hint">{hint}</span>
      </span>
      {raw(CHEVRON_ICON)}
    </a>
  );
}

function MoreRow({ eventId, setting }: { eventId: number; setting: Setting }) {
  const { edit, sheet, title, hint, value, id, isPaidOnly, isDestructive, isHidden } = setting;
  if (edit.in === "host-page") return <PageRow path={hostPagePath(eventId, "settings")} title={title} hint={hint} />;
  if (edit.in !== "more") return null;
  if (edit.switches) return edit.switches.map((option) => <SwitchRow eventId={eventId} option={option} />);
  const classes = ["edit-row", isPaidOnly ? "paid-only" : "", isDestructive ? "destructive" : ""];
  return (
    <button type="button" class={classes.filter(Boolean).join(" ")} data-sheet={sheet} id={id} hidden={isHidden}>
      <span class="about">
        <span class="title">{title}</span>
        <span class="hint">{hint}</span>
      </span>
      <span class={isPaidOnly ? "plan-stamp" : "value"}>{value}</span>
      {raw(CHEVRON_ICON)}
    </button>
  );
}

function MoreSheet({ eventId, settings }: { eventId: number; settings: Setting[] }) {
  return (
    <dialog id="edit-more-sheet" class="sheet" aria-labelledby="edit-more-sheet-title">
      <SheetHeader>
        <h2 id="edit-more-sheet-title">{MORE_OPTIONS}</h2>
      </SheetHeader>
      {MORE_GROUPS.map(({ group, title }) => (
        <>
          <h3>{title}</h3>
          <div class="edit-group">
            {group === "event" ? <PageRow path={hostPagePath(eventId, "share")} title="Share and print" hint="Your link and QR code, print kit and plan." /> : null}
            {group === "event" ? <PageRow path={hostPagePath(eventId, "stats")} {...STATS_WORDS} /> : null}
            {settings
              .filter(({ edit }) => (edit.in === "more" ? edit.group === group : edit.in === "host-page" && group === "event"))
              .map((setting) => (
                <MoreRow eventId={eventId} setting={setting} />
              ))}
          </div>
        </>
      ))}
    </dialog>
  );
}

function CoverForm({ event }: { event: OwnedEvent }) {
  return (
    <form method="post" action={`/host/events/${event.id}/welcome`} class="cover-form" hidden>
      <input type="hidden" name="cover" value={event.cover_photo_id ?? ""} />
    </form>
  );
}

function opensSheet(setting: Setting | null | undefined): boolean {
  return setting != null && !(setting.edit.in === "more" && setting.edit.switches);
}

export type EditEventProps = { event: OwnedEvent; hasPhotos: boolean; storedPhotos: number; url: URL; country: string | undefined; parts: HostEventPageParts[]; spots: HostEventPageSpots[] };

export function EditEvent({ event, hasPhotos, storedPhotos, url, country, parts, spots }: EditEventProps) {
  const { look, settings, danger } = eventSettings(event, parts, wayUpIn(spots));
  const all = [...settings, ...look, ...danger];
  const css = EDIT_EVENT_CSS + parts.map((part) => part.css ?? "").join("");
  const hasCover = event.cover_photo_id !== null;
  const notes: Child[] = parts.map((part) => part.guestPageNote?.(event));
  return (
    <div id="edit-event">
      <style>{raw(styleText(css))}</style>
      <strong class="edit-only" id="edit-hint" data-place="bar">
        Tap anything outlined
      </strong>
      <button type="button" class="edit-only bar-button" id="edit-done" data-place="bar">
        Done
      </button>
      <div class="edit-only" id="edit-look" data-place="under-header">
        {hasPhotos && !hasCover ? (
          <button type="button" data-sheet="cover-sheet">
            {raw(COVER_ICON)}
            Add a cover
          </button>
        ) : null}
        {notes}
      </div>
      {hasPhotos && hasCover ? <EditPart sheet="cover-sheet" on={{ in: "part", covers: "#top", outlines: "#cover-open", label: "Edit the cover photo" }} isRound /> : null}
      {all.map((setting) => (
        <EditOnPage setting={setting} />
      ))}
      <div class="edit-only" id="edit-bar" data-place="page">
        <button type="button" data-sheet="edit-more-sheet">
          {raw(FILTER_ICON)}
          <span class="edit-words">
            <b>{MORE_OPTIONS}</b>
            <small>Who can join, approving photos, likes</small>
          </span>
        </button>
      </div>
      <MoreSheet eventId={event.id} settings={all} />
      <DetailsSheet event={event} />
      <WelcomeSheet event={event} cover="own-sheet" />
      {hasPhotos ? (
        <CoverSheet event={event}>
          <CoverForm event={event} />
        </CoverSheet>
      ) : null}
      {canSetWhoJoins(event) ? <JoinSheet event={event} spots={spots} /> : null}
      {parts.map((part) => (opensSheet(part.settingAfterJoin?.(event)) ? part.sheetAfterJoin?.(event) : null))}
      {parts.map((part) => (opensSheet(part.settingBeforeJustMe?.(event)) ? part.sheetBeforeJustMe?.(event) : null))}
      <ExtendSheet event={event} />
      <RevokeSheet event={event} />
      <DeleteEventSheet event={event} storedPhotos={storedPhotos} />
      {parts.map((part) => part.sheet?.(event, url, country, spots))}
      <script type="module" src={clientScriptUrl("reveal")} />
    </div>
  );
}
