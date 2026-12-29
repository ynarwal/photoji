export const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "image/avif": "avif" };
export const IMAGE_TYPES = new Set(Object.keys(EXTENSIONS));

// Every table with a photo_id column; deleting a photo or an event clears its rows in each.
export const PHOTO_TABLES = ["comments", "likes", "guest_likes", "photo_uploaders", "photo_reports", "face_records"];

// Leaves out videos from when events took them, which stay stored until their event expires. The + keeps SQLite from sorting the whole event through the index on this column.
export const IS_PHOTO_SQL = "+duration_ms IS NULL";

export const UPLOAD_LIMIT_WINDOW_MS = 60 * 60 * 1000;

export function roomTakenSql(eventId: string, since: string): string {
  return `((SELECT COUNT(*) FROM photos WHERE event_id = ${eventId} AND ${IS_PHOTO_SQL}) + (SELECT COUNT(*) FROM pending_uploads WHERE event_id = ${eventId} AND created_at > ${since} AND room_freed_at IS NULL))`;
}

// The original photos of a studio's running events, with the ones on their way.
// Its smaller copies only count once they outweigh the originals, which no real photo's do.
export function studioBytesSql(studioId: string, now: string): string {
  const stored = (total: string, each: string) => `COALESCE(held.${total}, (SELECT COALESCE(SUM(${each}), 0) FROM photos WHERE event_id = held.id))`;
  const onTheirWay = (each: string) =>
    `(SELECT COALESCE(SUM(${each}), 0) FROM pending_uploads WHERE event_id = held.id AND created_at > ${now} - ${UPLOAD_LIMIT_WINDOW_MS} AND room_freed_at IS NULL)`;
  const originals = `COALESCE(SUM(${stored("photo_bytes", "original_bytes")} + ${onTheirWay("declared_original_bytes")}), 0)`;
  const copies = `COALESCE(SUM(${stored("copy_bytes", "copy_bytes")} + ${onTheirWay("declared_copy_bytes")}), 0)`;
  return `(SELECT MAX(${originals}, ${copies}) FROM events AS held WHERE held.studio_id = ${studioId} AND held.plan = 'studio' AND held.expires_at > ${now})`;
}

// How many likes a row of photos has. Likes from before guest_likes are still in the likes table.
export const LIKE_COUNT_SQL = "((SELECT COUNT(*) FROM guest_likes WHERE photo_id = photos.id) + (SELECT COUNT(*) FROM likes WHERE photo_id = photos.id))";

export function slug(text: string, fallback: string): string {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  return [...words].slice(0, 40).join("").replace(/-$/, "") || fallback;
}

export function attachmentHeader(filename: string): string {
  const asciiName = filename.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-zA-Z0-9.]+/g, "-").replace(/^-+/, "");
  const wellFormed = filename.replace(/\p{Cs}/gu, "�");
  // encodeURIComponent leaves ' ( ) * alone, but RFC 5987 doesn't allow them.
  const encoded = encodeURIComponent(wellFormed).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encoded}`;
}

export function downloadName(eventName: string, id: string, contentType: string): string {
  return `${slug(eventName, "photo")}-${id.slice(0, 8)}.${EXTENSIONS[contentType] ?? "jpg"}`;
}
