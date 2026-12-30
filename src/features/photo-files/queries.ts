import type { AlbumsRow, PhotosRow } from "../../core/db-rows.generated";
import { EVENT_COLUMNS, EVENT_LIVE, guestId, type EventRow } from "../../core/event";
import { takeEarlyFile } from "../../core/early-files/queries";
import { eventHost } from "../../core/host-session";
import { IS_PHOTO_SQL, roomTakenSql, studioBytesSql } from "../../core/photos";
import { STUDIO_BYTES } from "../../core/studio-room";
import { takePreloadedPhoto, type OpenEvent, type PreloadedPhoto } from "../../core/queries";
import { approvedVisibleSql, isRevealed, parseReveal, type RevealColumns } from "../../core/reveal";
import type { Flag } from "../ai-check";
import type { OriginalName } from "./original-name";
import type { ZipViewer } from "./zip-link";

export type PhotoCopy = Pick<PhotosRow, "id" | "approved" | "content_type">;
export type ZipPhoto = Pick<PhotosRow, "id" | "guest_name" | "content_type"> & { at: number };
export type UploadChecks = { recent: { n: number; eventPhotos: number; studioBytes: number }; album: Pick<AlbumsRow, "id" | "event_id"> | undefined; copy: PhotoCopy | undefined };

export type NewPhoto = {
  id: string;
  eventId: number;
  guestName: string;
  guestId: string;
  originalName: OriginalName | null;
  contentType: string;
  originalBytes: number;
  copyBytes: number;
  albumId: number | null;
  pending: boolean;
  flag: Promise<Flag | null>;
  contentHash: string | null;
  width: number | null;
  height: number | null;
  takenAt: number | null;
};
// How many photos the event holds, or null for no limit. Direct uploads started after `since` take up room too.
export type Room = { limit: number | null; since: number; eventDate: string; studioId: number | null; countsBytes: boolean };
export type PhotoFiles = { original: File; thumb: File; display: File | null };

// Nothing writes `clip` now, but deleting a video from when events took them still has to clear it.
export function photoKeys(eventId: number, id: string): { original: string; thumb: string; display: string; clip: string } {
  const folder = `events/${eventId}/${id}`;
  return { original: `${folder}/original`, thumb: `${folder}/thumb`, display: `${folder}/display`, clip: `${folder}/clip` };
}

function findPhotoAccess(env: Env, eventId: number, id: string, guestId: string | null): Promise<(PreloadedPhoto & RevealColumns) | null> {
  return env.DB.prepare(
    `SELECT photos.approved, photos.guest_id, photos.content_type, photos.awaiting_original, events.reveal_mode, events.reveal_at, EXISTS (SELECT 1 FROM photo_uploaders WHERE photo_id = photos.id AND guest_id = ?3) AS is_co_uploader FROM photos JOIN events ON events.id = photos.event_id WHERE photos.id = ?1 AND photos.event_id = ?2 AND ${IS_PHOTO_SQL}`,
  )
    .bind(id, eventId, guestId)
    .first<PreloadedPhoto & RevealColumns>();
}

// Not exported, and only viewablePhoto makes one, so a query that takes a ViewablePhoto can't run for a photo the visitor may not see.
class CheckedPhoto {
  protected readonly isViewable = true;
  constructor(
    readonly eventId: number,
    readonly id: string,
    readonly contentType: string,
    readonly awaitingOriginal: boolean,
  ) {}
}
export type ViewablePhoto = CheckedPhoto;

export async function viewablePhoto(request: Request, env: Env, event: OpenEvent, id: string): Promise<ViewablePhoto | null> {
  const gid = guestId(request, event.share_token);
  const preloaded = takePreloadedPhoto(env, id);
  const photo =
    preloaded !== undefined
      ? preloaded && { ...preloaded, reveal_mode: event.reveal_mode, reveal_at: event.reveal_at }
      : await findPhotoAccess(env, event.id, id, gid);
  if (!photo) return null;
  const allowed = new CheckedPhoto(event.id, id, photo.content_type, photo.awaiting_original === 1);
  const isPublic = photo.approved === 1 && isRevealed(parseReveal(photo));
  if (isPublic) return allowed;
  const isUploader = gid !== null && gid === photo.guest_id;
  if (isUploader || photo.is_co_uploader === 1) return allowed;
  return (await eventHost(request, env, event)) ? allowed : null;
}

// The event an emailed link's token belongs to, or the one a zip link names.
export function findEventToDownload(env: Env, token: string, linkedEventId: number | null): Promise<EventRow | null> {
  return env.DB.prepare(`SELECT ${EVENT_COLUMNS} FROM events WHERE (download_token = ? OR id = ?) AND ${EVENT_LIVE}`)
    .bind(token, linkedEventId, Date.now())
    .first<EventRow>();
}

export async function listZipPhotos(env: Env, eventId: number, viewer: ZipViewer, selected: string[] | null): Promise<ZipPhoto[]> {
  // One JSON list rather than a parameter per id, since D1 takes at most 100 parameters.
  const filter = selected ? " AND id IN (SELECT value FROM json_each(?4))" : "";
  const photos = await env.DB.prepare(
    `SELECT id, guest_name, content_type, COALESCE(taken_at, created_at) AS at FROM photos WHERE event_id = ?1 AND awaiting_original = 0 AND ${approvedVisibleSql("?2", "?3")}${filter} ORDER BY created_at, rowid`,
  )
    .bind(eventId, viewer.everyone ? 1 : 0, viewer.guestId, ...(selected ? [JSON.stringify(selected)] : []))
    .all<ZipPhoto>();
  return photos.results;
}

export async function readOriginal(env: Env, eventId: number, id: string): Promise<ReadableStream<Uint8Array> | null> {
  return (await env.PHOTOS.get(`events/${eventId}/${id}/original`))?.body ?? null;
}

export function headOriginal(env: Env, photo: ViewablePhoto): Promise<R2Object | null> {
  return env.PHOTOS.head(`events/${photo.eventId}/${photo.id}/original`);
}

export function getOriginalRange(env: Env, photo: ViewablePhoto, range: R2Range, onlyIf: Headers): Promise<R2ObjectBody | R2Object | null> {
  return env.PHOTOS.get(`events/${photo.eventId}/${photo.id}/original`, { range, onlyIf });
}

export async function getPhotoFile(env: Env, photo: ViewablePhoto, kind: string, onlyIf: Headers): Promise<R2ObjectBody | R2Object | null> {
  const key = `events/${photo.eventId}/${photo.id}/${kind}`;
  const early = await takeEarlyFile(env, key);
  return early ?? env.PHOTOS.get(key, { onlyIf });
}

function copyStatement(env: Env, eventId: number, contentHash: string | null): D1PreparedStatement {
  return env.DB.prepare("SELECT id, approved, content_type FROM photos WHERE event_id = ? AND content_hash = ?").bind(eventId, contentHash);
}

function uploaderStatement(env: Env, photoId: string, eventId: number, guestId: string): D1PreparedStatement {
  return env.DB.prepare(
    "INSERT OR IGNORE INTO photo_uploaders (photo_id, guest_id) SELECT id, ? FROM photos WHERE id = ? AND event_id = ? AND guest_id IS NOT ?",
  ).bind(guestId, photoId, eventId, guestId);
}

export function findCopy(env: Env, eventId: number, contentHash: string | null): Promise<PhotoCopy | null> {
  return copyStatement(env, eventId, contentHash).first<PhotoCopy>();
}

export async function roomTaken(env: Env, eventId: number, since: number): Promise<number> {
  return Number(await env.DB.prepare(`SELECT ${roomTakenSql("?1", "?2")} AS taken`).bind(eventId, since).first("taken"));
}

export async function studioBytes(env: Env, studioId: number, now: number): Promise<number> {
  return Number(await env.DB.prepare(`SELECT ${studioBytesSql("?1", "?2")} AS bytes`).bind(studioId, now).first("bytes"));
}

export async function countGuest(env: Env, eventId: number, guestId: string): Promise<void> {
  await env.DB.prepare("INSERT OR IGNORE INTO event_guests (event_id, guest_id, counted_at) VALUES (?, ?, ?)").bind(eventId, guestId, Date.now()).run();
}

// A NULL parameter makes a read match nothing, so all three always run in one batch.
// eventPhotos includes photos still on their way straight to R2. It can be out of date by the time the photo is saved, so the inserts check for room again.
export async function uploadChecks(env: Env, photo: PhotoToCheck): Promise<UploadChecks> {
  return readChecks(await env.DB.batch(checkStatements(env, photo)));
}

export type PhotoToCheck = { eventId: number; studioId: number | null; limitGuestId: string | null; since: number; albumId: number | null; contentHash: string | null };

export function checkStatements(env: Env, { eventId, studioId, limitGuestId, since, albumId, contentHash }: PhotoToCheck): D1PreparedStatement[] {
  return [
    env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM photos WHERE event_id = ?1 AND guest_id = ?2 AND created_at > ?3) + (SELECT COUNT(*) FROM pending_uploads WHERE event_id = ?1 AND guest_id = ?2 AND created_at > ?3) AS n,
        ${roomTakenSql("?1", "?3")} AS eventPhotos, ${studioBytesSql("?4", "?5")} AS studioBytes`,
    ).bind(eventId, limitGuestId, since, studioId, Date.now()),
    env.DB.prepare("SELECT id, event_id FROM albums WHERE id = ?").bind(albumId),
    copyStatement(env, eventId, contentHash),
  ];
}

export function readChecks([recentRows, albumRows, copyRows]: D1Result[]): UploadChecks {
  return {
    recent: recentRows!.results[0] as UploadChecks["recent"],
    album: albumRows!.results[0] as UploadChecks["album"],
    copy: copyRows!.results[0] as PhotoCopy | undefined,
  };
}

// Null when the new photo went in, or "full" when others took the last room. Otherwise a parallel upload of the same file won, and this is its copy.
export async function storeNewPhoto(env: Env, photo: NewPhoto, { original, thumb, display }: PhotoFiles, room: Room): Promise<PhotoCopy | "full" | null> {
  const keys = photoKeys(photo.eventId, photo.id);
  const { contentHash } = photo;
  const puts = [
    env.PHOTOS.put(keys.original, original.stream(), { httpMetadata: { contentType: original.type }, ...(contentHash === null ? {} : { sha256: contentHash }) }),
    env.PHOTOS.put(keys.thumb, thumb.stream(), { httpMetadata: { contentType: "image/jpeg" } }),
    display ? env.PHOTOS.put(keys.display, display.stream(), { httpMetadata: { contentType: "image/jpeg" } }) : null,
  ];
  try {
    await Promise.all(puts);
  } catch (err) {
    // Promise.all rejects early; let the other writes land so the delete removes them.
    await Promise.allSettled(puts);
    await env.PHOTOS.delete(Object.values(keys));
    throw err;
  }
  return insertPhoto(env, photo, room, "just stored");
}

class AlreadyFinished extends Error {}

// Adds the row of a photo whose files are already in R2, and deletes the files when the event has the photo already or is full.
// A pending upload's row goes in the same transaction. Its photo needs that row, and takes the room it held.
async function insertPhoto(env: Env, photo: NewPhoto, room: Room, source: "just stored" | "pending upload"): Promise<PhotoCopy | "full" | null> {
  const files = Object.values(photoKeys(photo.eventId, photo.id));
  try {
    const flag = await photo.flag;
    const isApproved = !photo.pending && flag === null;
    const countBytes = room.countsBytes ? [countBytesStatement(env, photo, source)] : [];
    const closePending = source === "pending upload" ? [env.DB.prepare("DELETE FROM pending_uploads WHERE id = ? RETURNING room_freed_at").bind(photo.id)] : [];
    const results = await env.DB.batch([
      env.DB.prepare(
        `INSERT OR IGNORE INTO photos (id, event_id, guest_name, content_type, created_at, album_id, guest_id, approved, content_hash, original_bytes, width, height, taken_at, flag, copy_bytes, original_name)
          SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?21, ?22 WHERE (?17 = 0 OR EXISTS (SELECT 1 FROM pending_uploads WHERE id = ?1))
            AND (EXISTS (SELECT 1 FROM pending_uploads WHERE id = ?1 AND room_freed_at IS NULL) OR (?15 IS NULL OR ${roomTakenSql("?2", "?16")} < ?15) AND ${studioBytesSql("?19", "?5")} < ?20)
            AND (SELECT event_date FROM events WHERE id = ?2) = ?18`,
      ).bind(photo.id, photo.eventId, photo.guestName, photo.contentType, Date.now(), photo.albumId, photo.guestId, isApproved ? 1 : 0, photo.contentHash, photo.originalBytes, photo.width, photo.height, photo.takenAt, flag, room.limit, room.since, source === "pending upload" ? 1 : 0, room.eventDate, room.studioId, STUDIO_BYTES, photo.copyBytes, photo.originalName),
      uploaderStatement(env, photo.id, photo.eventId, photo.guestId),
      ...countBytes,
      ...closePending,
    ]);
    if (results[0]!.meta.changes > 0) return null;
    const pending = source === "pending upload" ? results.at(-1)?.results[0] : undefined;
    const wasFinished = source === "pending upload" && pending === undefined;
    if (wasFinished) throw new AlreadyFinished("this upload was already finished");
    // Our uploader row matched nothing, so a winner needs one.
    await env.PHOTOS.delete(files);
    const winner = await findCopy(env, photo.eventId, photo.contentHash);
    if (winner) return winner;
    const hadRoom = room.limit === null || (pending !== undefined && Object(pending).room_freed_at === null);
    if (hadRoom) throw new Error("lost the race to a photo that is already gone, or to a new event date");
    return "full";
  } catch (err) {
    // The files belong to the photo the first finish recorded.
    if (err instanceof AlreadyFinished) throw err;
    // The database can save the row and still lose its answer. If this check fails too, the files stay: ones without a row go with the event.
    if (await hasPhoto(env, photo.id)) {
      console.warn(`saved a photo, but lost the database's answer: ${err instanceof Error ? err.message : "unknown error"}`);
      return null;
    }
    // A pending upload keeps its row when the write fails, so its files stay for the phone to finish again.
    if (source === "just stored") await env.PHOTOS.delete(files);
    throw err;
  }
}

function countBytesStatement(env: Env, { id, eventId, originalBytes, copyBytes }: NewPhoto, source: "just stored" | "pending upload"): D1PreparedStatement {
  return env.DB.prepare(
    "UPDATE events SET photo_bytes = photo_bytes + ?3, copy_bytes = copy_bytes + ?5 WHERE id = ?2 AND EXISTS (SELECT 1 FROM photos WHERE id = ?1) AND (?4 = 0 OR EXISTS (SELECT 1 FROM pending_uploads WHERE id = ?1))",
  ).bind(id, eventId, originalBytes, source === "pending upload" ? 1 : 0, copyBytes);
}

async function hasPhoto(env: Env, id: string): Promise<boolean> {
  return (await env.DB.prepare("SELECT 1 AS ok FROM photos WHERE id = ?").bind(id).first()) !== null;
}

// Only one request can take the pending row, so a repeated finish can't record the photo twice or delete its files.
// Room was held for the photo when it started, so there is no limit here unless that room was given back. The AI check comes first, so held room is given up only as the photo takes it.
export async function recordPendingUpload(env: Env, photo: NewPhoto, room: Room): Promise<PhotoCopy | "full" | null> {
  await photo.flag;
  return insertPhoto(env, photo, room, "pending upload");
}

// For uploads the event doesn't need, or that the phone gave up on. Their rows stay, so a finish sent again still works and the hourly limit still counts them.
export async function freeRoom(env: Env, eventId: number, guestId: string, ids: string[]): Promise<void> {
  await env.DB.prepare("UPDATE pending_uploads SET room_freed_at = ? WHERE event_id = ? AND guest_id = ? AND id IN (SELECT value FROM json_each(?))").bind(Date.now(), eventId, guestId, JSON.stringify(ids)).run();
}

export async function readCopies(env: Env, eventId: number, id: string): Promise<Blob[]> {
  const keys = photoKeys(eventId, id);
  const read = async (kind: "thumb" | "display") => {
    const copy = await env.PHOTOS.get(keys[kind]);
    if (!copy) throw new Error(kind === "thumb" ? "the uploaded thumbnail is gone" : "the uploaded screen-sized copy is gone");
    return copy.blob();
  };
  return Promise.all([read("thumb"), read("display")]);
}

// Files a photo added again from an album, unless it is already in an album.
function fileStatement(env: Env, photoId: string, eventId: number, albumId: number | null): D1PreparedStatement {
  return env.DB.prepare(
    "UPDATE photos SET album_id = (SELECT id FROM albums WHERE id = ?3 AND event_id = ?2) WHERE id = ?1 AND event_id = ?2 AND album_id IS NULL",
  ).bind(photoId, eventId, albumId);
}

// Returns the album the photo ends up in, which is another one when it was already filed.
export async function addUploader(env: Env, photoId: string, eventId: number, guestId: string, { albumId, originalName }: { albumId: number | null; originalName: OriginalName | null }): Promise<number | null> {
  const [, , photos] = await env.DB.batch<Pick<PhotosRow, "album_id">>([
    uploaderStatement(env, photoId, eventId, guestId),
    fileStatement(env, photoId, eventId, albumId),
    env.DB.prepare("SELECT album_id FROM photos WHERE id = ? AND event_id = ?").bind(photoId, eventId),
    env.DB.prepare("UPDATE photos SET original_name = ?3 WHERE id = ?1 AND event_id = ?2 AND original_name IS NULL AND ?3 IS NOT NULL").bind(photoId, eventId, originalName),
  ]);
  return photos?.results[0]?.album_id ?? null;
}
