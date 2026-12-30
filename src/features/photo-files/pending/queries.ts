import type { PendingUploadsRow } from "../../../core/db-rows.generated";
import { roomTakenSql, studioBytesSql } from "../../../core/photos";
import { STUDIO_BYTES } from "../../../core/studio-room";
import { OPENING_BYTES } from "../image-bytes";
import { parseOriginalName, type OriginalName } from "../original-name";
import { checkStatements, photoKeys, readChecks, type Room, type UploadChecks } from "../queries";

type ClipColumn = "duration_ms" | "declared_clip_bytes" | "original_upload_id" | "clip_upload_id";
export type PendingUpload = Omit<PendingUploadsRow, "created_at" | "declared_hash" | "declared_original_bytes" | "declared_copy_bytes" | "room_freed_at" | "latitude" | "longitude" | "original_name" | ClipColumn> & { original_name: OriginalName | null };

export type UploadToHold = PendingUpload & { declared_original_bytes: number; declared_copy_bytes: number };
type Limits = { room: Room; guestId: string | null; perHour: number };

// Checks a photo and holds room for it in one transaction. The conditions on the row are the refusals the caller makes from the checks,
// so a photo it refuses holds nothing, and isHeld is false without a refusal only when others took the last room.
export async function holdRoom(env: Env, upload: UploadToHold, { room, guestId, perHour }: Limits): Promise<{ checks: UploadChecks; isHeld: boolean }> {
  const statements = checkStatements(env, { eventId: upload.event_id, studioId: room.studioId, limitGuestId: guestId, since: room.since, albumId: upload.album_id, contentHash: null });
  const hold = env.DB.prepare(
    `INSERT INTO pending_uploads (id, event_id, guest_id, content_type, album_id, width, height, taken_at, created_at, declared_original_bytes, declared_copy_bytes, original_name)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?15, ?18, ?19
      WHERE (?10 IS NULL OR ${roomTakenSql("?2", "?11")} < ?10)
        AND ${studioBytesSql("?16", "?9")} < ?17
        AND (SELECT COUNT(*) FROM photos WHERE event_id = ?2 AND guest_id = ?12 AND created_at > ?11) + (SELECT COUNT(*) FROM pending_uploads WHERE event_id = ?2 AND guest_id = ?12 AND created_at > ?11) + 1 <= ?13
        AND NOT EXISTS (SELECT 1 FROM albums WHERE id = ?5 AND event_id <> ?2)
        AND (SELECT event_date FROM events WHERE id = ?2) = ?14`,
  ).bind(upload.id, upload.event_id, upload.guest_id, upload.content_type, upload.album_id, upload.width, upload.height, upload.taken_at, Date.now(), room.limit, room.since, guestId, perHour, room.eventDate, upload.declared_original_bytes, room.studioId, STUDIO_BYTES, upload.declared_copy_bytes, upload.original_name);
  const results = await env.DB.batch([...statements, hold]);
  return { checks: readChecks(results), isHeld: (results.at(-1)?.meta.changes ?? 0) > 0 };
}

function parsePendingUpload(row: Record<string, unknown>): PendingUpload {
  const { id, event_id, guest_id, content_type } = row;
  const hasTypes = typeof id === "string" && typeof event_id === "number" && typeof guest_id === "string" && typeof content_type === "string";
  if (!hasTypes) throw new Error("A pending upload has a column of the wrong type");
  const numberOrNull = (value: unknown) => (typeof value === "number" ? value : null);
  return { id, event_id, guest_id, content_type, album_id: numberOrNull(row.album_id), width: numberOrNull(row.width), height: numberOrNull(row.height), taken_at: numberOrNull(row.taken_at), original_name: parseOriginalName(row.original_name) };
}

export async function findPendingUpload(env: Env, eventId: number, id: string, guestId: string, since: number): Promise<PendingUpload | null> {
  const row = await env.DB.prepare("SELECT * FROM pending_uploads WHERE id = ? AND event_id = ? AND guest_id = ? AND created_at > ?").bind(id, eventId, guestId, since).first();
  return row ? parsePendingUpload(row) : null;
}

export type UploadedSizes = { original: number; thumb: number; display: number };
export type Openings = { original: Uint8Array; thumb: Uint8Array; display: Uint8Array };

async function opening(env: Env, key: string): Promise<{ size: number; bytes: Uint8Array } | null> {
  const object = await env.PHOTOS.get(key, { range: { offset: 0, length: OPENING_BYTES } });
  return object ? { size: object.size, bytes: new Uint8Array(await object.arrayBuffer()) } : null;
}

// The caller must read `original` or cancel it.
export async function uploadedFiles(env: Env, eventId: number, id: string): Promise<{ sizes: UploadedSizes; openings: Openings; original: ReadableStream<Uint8Array> } | null> {
  const keys = photoKeys(eventId, id);
  const [original, originalStart, thumb, display] = await Promise.all([env.PHOTOS.get(keys.original), opening(env, keys.original), opening(env, keys.thumb), opening(env, keys.display)]);
  if (original && originalStart && thumb && display) {
    return { sizes: { original: original.size, thumb: thumb.size, display: display.size }, openings: { original: originalStart.bytes, thumb: thumb.bytes, display: display.bytes }, original: original.body };
  }
  await original?.body.cancel();
  return null;
}

// Throws away a photo sent straight to R2 that is refused once it arrives.
export async function dropPendingUpload(env: Env, eventId: number, id: string): Promise<void> {
  await env.PHOTOS.delete(Object.values(photoKeys(eventId, id)));
  await env.DB.prepare("DELETE FROM pending_uploads WHERE id = ? AND event_id = ?").bind(id, eventId).run();
}

// R2 deletes at most 1,000 files in one call, and each upload may have four.
const CLEARED_AT_ONCE = 250;

export async function clearPendingUploads(env: Env, before: number): Promise<void> {
  for (;;) {
    const rows = await env.DB.prepare("SELECT * FROM pending_uploads WHERE created_at <= ? LIMIT ?").bind(before, CLEARED_AT_ONCE).all();
    const stale = rows.results.map(parsePendingUpload);
    if (stale.length === 0) return;
    await env.PHOTOS.delete(stale.flatMap((upload) => Object.values(photoKeys(upload.event_id, upload.id))));
    await env.DB.prepare("DELETE FROM pending_uploads WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(stale.map((upload) => upload.id))).run();
  }
}
