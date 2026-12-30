import { CAMERA_ICON, CARDS_ICON, COPY_ICON, EYE_ICON, MAIL_ICON, PEN_ICON, PLUS_ICON, PRINT_ICON, QR_ICON, SHARE_ICON } from "../../icons";
import { slug } from "../../core/photos";
import { HOST_MANIFEST_PATH, formatCount, formatEventDates, installHead, lastPhotoLine, qrSvg, raw } from "../../core/html";
import { originFor } from "../../core/site";
import { clientScriptUrl } from "../../core/client-scripts";
import { EventLinks, MissingKeyNote } from "../../core/face-key-parts";
import { Layout, SheetHeader } from "../../core/layout";
import { daysLeft } from "../expiry";
import type { OwnedEvent } from "../../core/host-session";
import { wayUpIn, type HostEventPageParts, type HostEventPageSpots, type WayUp } from "../../core/feature";
import { Toast } from "../../core/toast";
import { StatsCard, type EventCounts, type EventStats } from "../stats";
import { canExtend, hasPaidFeatures, isStudioOver } from "../../core/event";
import { hasStarted, OPEN_IT_NOW, openingDay, startWords, TRY_OUT_PHOTOS } from "../../core/event-start";
import { EXTENSION_DAYS } from "../../core/kept-days";
import { AppBar, BACK_TO_EVENTS, HOST_THEME_COLOUR, HostMain } from "../../core/host-layout";
import { HOST_EVENT_CSS } from "./styles";
import { HOST_PAGES, hostPagePath, type HostPage } from "../../core/host-pages";
import { MORE_OPTIONS } from "../../core/setting";
import { Checklist, DangerGroup, LookGroup, SettingsGroup, SwitchedOn } from "./settings";
import { canUpgradeToKeep, eventSettings } from "./settings-list";
import { SettingsSheets } from "./settings-sheets";
import { CoverSheet } from "./cover-sheet";
import { SlideshowSheet } from "./slideshow-sheet";

// Keeps the host and the first 4 token characters, then the last 3: photos.example.com/e/0e02…57e
function shortLink(link: string): string {
  const bare = link.replace(/^https?:\/\//, "");
  const tokenStart = bare.lastIndexOf("/") + 1;
  return `${bare.slice(0, tokenStart + 4)}…${bare.slice(-3)}`;
}

type HostEventProps = {
  event: OwnedEvent;
  page: HostPage;
  counts: EventCounts;
  storedPhotos: number;
  // Only the Stats page loads these.
  stats: EventStats | null;
  hasPhotos: boolean;
  lastPhotoAt: number | null;
  url: URL;
  country: string | undefined;
  parts: HostEventPageParts[];
  spots: HostEventPageSpots[];
};

function CoverButton({ event }: { event: OwnedEvent }) {
  const coverId = event.cover_photo_id;
  const label = coverId ? "Change the cover photo" : "Add a cover photo";
  return (
    <button type="button" id="cover-change-hero" class={coverId ? undefined : "no-cover"} aria-haspopup="dialog" aria-label={label}>
      {coverId ? <img src={`/e/${event.share_token}/photos/${coverId}/thumb`} alt="" /> : raw(CAMERA_ICON)}
      {coverId ? <span class="badge">{raw(PEN_ICON)}</span> : null}
    </button>
  );
}

function CoverSlot({ event, hasPhotos }: { event: OwnedEvent; hasPhotos: boolean }) {
  return <div id="cover-slot">{event.cover_photo_id || hasPhotos ? <CoverButton event={event} /> : null}</div>;
}

function KeepLongerButton({ event, wayUp }: { event: OwnedEvent; wayUp: WayUp | null }) {
  if (canExtend(event)) {
    return (
      <button type="button" class="extend-soon" data-sheet="extend-sheet">
        Extend by {EXTENSION_DAYS} days
      </button>
    );
  }
  return (
    <button type="button" class="extend-soon" data-sheet="upgrade-sheet">
      {wayUp === "plan" ? "Start the plan to keep it longer" : "Upgrade to keep it longer"}
    </button>
  );
}

function EventHeader({ event, counts, wayUp }: { event: OwnedEvent; counts: EventCounts; wayUp: WayUp | null }) {
  const unit = event.just_me === 1 ? "visitor" : "guest";
  const guests = counts.guests === 1 ? `1 ${unit}` : `${formatCount(counts.guests)} ${unit}s`;
  const isClose = daysLeft(event.expires_at).soon;
  const canBeKept = canExtend(event) || canUpgradeToKeep(event, wayUp);
  return (
    <div class="event-header">
      {isClose && canBeKept ? <KeepLongerButton event={event} wayUp={wayUp} /> : null}
      <span class="guest-count">{guests}</span>
    </div>
  );
}

function NotStartedCard({ event }: { event: OwnedEvent }) {
  if (hasStarted(event) || isStudioOver(event)) return null;
  return (
    <div class="sharecard" id="not-started">
      <h2 class="section-label">Not started yet</h2>
      <p class="lead">{startWords(event)}</p>
      <p class="note">
        Until the day before, {event.just_me === 1 ? `you can add up to ${TRY_OUT_PHOTOS} photos` : `you and your guests can add up to ${TRY_OUT_PHOTOS} photos in all`}, to try it out. Uploading opens on {openingDay(event)}. {OPEN_IT_NOW}
      </p>
      <p class="note">Once it holds more than {TRY_OUT_PHOTOS} photos, a new date no longer changes the day it’s deleted.</p>
    </div>
  );
}

function AddPhotos({ event }: { event: OwnedEvent }) {
  if (isStudioOver(event)) return null;
  return (
    <a class="pill" id="add-photos" href={`/e/${event.share_token}`}>
      {raw(PLUS_ICON)}
      Add photos
    </a>
  );
}

function ShareGroup({ event }: { event: OwnedEvent }) {
  const link = `${originFor(event)}/e/${event.share_token}`;
  return (
    <div class="sharecard" id="share">
      <h2 class="section-label">Share with guests</h2>
      <div class="group">
        <div class="share-buttons">
          <button type="button" class="copy icon" data-link={link} aria-label="Copy link">
            {raw(COPY_ICON)}
            Copy link
          </button>
          <button type="button" class="share icon" data-link={link} data-name={event.name} aria-label="Share" hidden>
            {raw(SHARE_ICON)}
            Share
          </button>
        </div>
        <div id="pw-note">
          {event.invite_only === 1 ? <p class="note">Only guests you’ve invited can get in</p> : null}
          {event.protected ? <p class="note">Guests will also need the password</p> : null}
          {event.invite_only === 1 ? (
            <button type="button" class="secondary action" id="invite-guest" data-sheet="join-sheet">
              {raw(MAIL_ICON)}
              Invite a guest
            </button>
          ) : null}
        </div>
        <a class="action" id="cards" href={`/host/events/${event.id}/cards`}>
          {raw(CARDS_ICON)}
          Print kit
        </a>
        <button type="button" class="secondary action" id="show-qr">
          {raw(QR_ICON)}
          Show QR code
        </button>
        <a class="secondary action" id="preview" href={`/e/${event.share_token}?preview=1`}>
          {raw(EYE_ICON)}
          See it as a guest
        </a>
      </div>
      {event.faces_enabled === 1 ? <MissingKeyNote className="missing-key" /> : null}
    </div>
  );
}

function QrSheet({ event }: { event: OwnedEvent }) {
  const link = `${originFor(event)}/e/${event.share_token}`;
  const short = shortLink(link);
  const pathAt = short.indexOf("/e/");
  return (
    <dialog id="qr-sheet" class="sheet" aria-labelledby="qr-title" data-qr-link={link}>
      <SheetHeader>
        <h2 id="qr-title">QR code</h2>
      </SheetHeader>
      <div class="qr">
        <div class="tile" role="img" aria-label="QR code for the event link">
          {raw(qrSvg(link))}
        </div>
      </div>
      <span class="link" data-link={link} data-short={short} role="button" tabindex={0} aria-expanded="false" title={link}>
        <span class="link-host">{short.slice(0, pathAt)}</span>
        <span class="link-path">{short.slice(pathAt)}</span>
      </span>
      <button type="button" class="secondary action print">
        {raw(PRINT_ICON)}
        Print QR code
      </button>
      <button type="button" class="secondary action" id="download-qr-png" data-src={`/host/events/${event.id}/qr.svg`} data-filename={`${slug(event.name, "event")}-qr.png`}>
        {raw(QR_ICON)}
        Download QR code
      </button>
      <a class="secondary action" id="download-qr" href={`/host/events/${event.id}/qr.svg`} download={`${slug(event.name, "event")}-qr.svg`}>
        {raw(QR_ICON)}
        Download for a print shop (SVG)
      </a>
    </dialog>
  );
}

const PAGE_LABELS: Record<HostPage, string> = { share: "Share", "guest-page": "Look", settings: MORE_OPTIONS, stats: "Stats" };
const TABS = HOST_PAGES.filter((page) => page !== "stats");

function currentTab(tab: HostPage, open: HostPage): "page" | "true" | undefined {
  if (tab === open) return "page";
  return tab === "settings" && open === "stats" ? "true" : undefined;
}

function PageNav({ eventId, shareToken, current }: { eventId: number; shareToken: string; current: HostPage }) {
  return (
    <nav id="section-nav" aria-label="Event pages">
      <div class="tabs">
        {TABS.map((page) => (
          <a href={hostPagePath(eventId, page)} aria-current={currentTab(page, current)}>
            {PAGE_LABELS[page]}
          </a>
        ))}
      </div>
      <a class="pill" href={`/e/${shareToken}`} aria-label="Open event">
        Open
      </a>
    </nav>
  );
}

function PageContent({ event, page, counts, stats, hasPhotos, url, country, parts, spots }: HostEventProps) {
  const wayUp = wayUpIn(spots);
  const { look, settings, danger } = eventSettings(event, parts, wayUp);
  if (page === "guest-page") return <LookGroup settings={look} notes={parts.map((part) => [part.guestPageNote?.(event), part.guestPageLink?.(event)])} />;
  if (stats) return <StatsCard stats={stats} justMe={event.just_me === 1} hasLikes={event.likes_enabled === 1} hasComments={event.comments_enabled === 1} />;
  if (page === "settings") {
    return (
      <>
        <SettingsGroup settings={settings} statsPath={hostPagePath(event.id, "stats")} />
        <Checklist event={event} hasPhotos={hasPhotos} />
        <DangerGroup settings={danger} />
      </>
    );
  }
  return (
    <>
      <EventHeader event={event} counts={counts} wayUp={wayUp} />
      {spots.map((spot) => spot.cardAfterHeader)}
      {parts.map((part) => part.cardAfterHeader?.(event, url, country, spots))}
      <AddPhotos event={event} />
      <ShareGroup event={event} />
      {spots.map((spot) => spot.cardAfterShare)}
      {parts.map((part) => part.cardAfterShare?.(event, counts.photos))}
      <NotStartedCard event={event} />
      <SwitchedOn settings={settings.filter((setting) => setting.isExtraOn)} />
      {parts.map((part) => part.cardAfterChecklist?.(event, url, country, spots))}
    </>
  );
}

export function HostEventPage(props: HostEventProps) {
  const { event, page, counts, storedPhotos, hasPhotos, lastPhotoAt, url, country, parts, spots } = props;
  const partsCss = parts.map((part) => part.css ?? "").join("");
  return (
    <Layout title={`${PAGE_LABELS[page]} · ${event.name}`} head={raw(installHead(HOST_MANIFEST_PATH, HOST_THEME_COLOUR))} css={HOST_EVENT_CSS + partsCss} bodyClass="host">
      <AppBar title={event.name} back={BACK_TO_EVENTS} beforeTitle={page === "guest-page" ? <CoverSlot event={event} hasPhotos={hasPhotos} /> : null} count={counts.photos} dateline={`${formatEventDates(event)} · ${daysLeft(event.expires_at).text}`} lastPhoto={lastPhotoAt === null ? null : lastPhotoLine(lastPhotoAt)} />
      <HostMain>
        <PageNav eventId={event.id} shareToken={event.share_token} current={page} />
        <section class="event">
          <PageContent {...props} />
          <SettingsSheets event={event} hasPhotos={hasPhotos} storedPhotos={storedPhotos} parts={parts} spots={spots} />
        </section>
        <Toast />
      </HostMain>
      <CoverSheet event={event} />
      <QrSheet event={event} />
      {hasPaidFeatures(event.plan) ? <SlideshowSheet event={event} /> : null}
      {spots.map((spot) => spot.sheetAtEnd)}
      {parts.map((part) => part.sheet?.(event, url, country, spots))}
      <script type="module" src={clientScriptUrl("host")} />
      {page === "share" || page === "settings" ? <EventLinks event={event} makesKey={page === "share" && event.faces_enabled === 1} /> : null}
      {page === "share" ? <script type="module" src={clientScriptUrl("host-share")} /> : null}
      {page === "stats" ? <script type="module" src={clientScriptUrl("host-stats")} /> : null}
    </Layout>
  );
}
