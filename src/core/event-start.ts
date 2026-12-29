import { DAY_MS, type EventRow } from "./event";
import { formatEventDate, formatEventDates } from "./html";
import { IS_PHOTO_SQL } from "./photos";

// Counted back from midnight UTC, so the evening before is covered in every time zone.
export const OPENS_BEFORE_MS = DAY_MS;
// What an event holds before it starts, from its host and guests together, so they can try it out.
export const TRY_OUT_PHOTOS = 10;
// The most photos an event can hold while its host can still change its dates.
export const MOVABLE_PHOTOS = 100;

// Stops counting once there are more than `most`, as every request may ask.
export function photosUpToSql(most: number): string {
  return `(SELECT COUNT(*) FROM (SELECT 1 FROM photos WHERE event_id = events.id AND ${IS_PHOTO_SQL} LIMIT ${most + 1}))`;
}

// photos_so_far is null when a guest's request didn't count, because the event's date has come.
export type StartColumns = Pick<EventRow, "event_date"> & { photos_so_far: number | null };

// Until an event starts, it takes only a few photos. One that already holds more has started whatever its date.
export function hasStarted({ event_date, photos_so_far }: StartColumns, now = Date.now()): boolean {
  const isBeforeOpening = now < Date.parse(event_date) - OPENS_BEFORE_MS;
  const isPastTryingOut = photos_so_far !== null && photos_so_far > TRY_OUT_PHOTOS;
  return !isBeforeOpening || isPastTryingOut;
}

// "trying" while an event that hasn't started still has room for a photo, "waiting" once it has none.
export type StartStage = "trying" | "waiting" | "started";

export function startStage(event: StartColumns, now = Date.now()): StartStage {
  if (hasStarted(event, now)) return "started";
  return (event.photos_so_far ?? 0) < TRY_OUT_PHOTOS ? "trying" : "waiting";
}

export const DATES_FIXED_MESSAGE = `This event has more than ${MOVABLE_PHOTOS} photos, so its dates are fixed.`;

export function areDatesFixed({ photos_so_far }: { photos_so_far: number }): boolean {
  return photos_so_far > MOVABLE_PHOTOS;
}

export function isExpiryHeld({ photos_so_far }: { photos_so_far: number }): boolean {
  return photos_so_far > TRY_OUT_PHOTOS;
}

type Dated = Pick<EventRow, "event_date" | "end_date">;

export function startWords(event: Dated, now = Date.now()): string {
  const dates = formatEventDates(event, now);
  return event.end_date === null ? `Starts ${dates}.` : `Runs from ${dates}.`;
}

export function openingDay({ event_date }: Pick<EventRow, "event_date">, now = Date.now()): string {
  return formatEventDate(new Date(Date.parse(event_date) - OPENS_BEFORE_MS).toISOString().slice(0, 10), now);
}

export const OPEN_IT_NOW = "To open it now, change the date to today or earlier in Edit event.";

// The guest page's script knows this refusal by how it begins (NOT_STARTED_WORDS in its _send-photo.ts).
export function triedOutMessage(event: Dated, isHost: boolean, now = Date.now()): string {
  const holds = `This event hasn’t started, so it holds up to ${TRY_OUT_PHOTOS} photos.`;
  if (isHost) return `${holds} Uploading opens on ${openingDay(event, now)}, the day before it starts. ${OPEN_IT_NOW}`;
  return `${holds} It starts ${formatEventDate(event.event_date, now)}, and you can add photos from the day before.`;
}
