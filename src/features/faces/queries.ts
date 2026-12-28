import { IS_PHOTO_SQL } from "../../core/photos";
import { gridVisibleSql } from "../../core/reveal";

export type GuestFaces = { enabled: boolean; opted: boolean; keyId: string | null; hasPhotos: boolean };
export type FaceViewer = { guestId: string; seesEveryone: boolean };
export type FaceCursor = { createdAt: number; seq: number };
export type SealedPhoto = { photoId: string; record: string };
export type ListedPhoto = { id: string; seq: number; createdAt: number; record: string | null };

const PHOTOS_PER_PAGE = 1000;

function wrongColumn(): never {
  throw new Error("A photo or face record has a column of the wrong type");
}

function parseId({ id }: Record<string, unknown>): string {
  return typeof id === "string" ? id : wrongColumn();
}

function parseListed(row: Record<string, unknown>): ListedPhoto {
  const { seq, created_at: createdAt, record } = row;
  const isListed = typeof seq === "number" && typeof createdAt === "number" && (record === null || typeof record === "string");
  return isListed ? { id: parseId(row), seq, createdAt, record } : wrongColumn();
}

export async function saveFaces(env: Env, eventId: number, enabled: number): Promise<void> {
  const setting = env.DB.prepare("UPDATE events SET faces_enabled = ? WHERE id = ?").bind(enabled, eventId);
  const dropRecords = env.DB.prepare("DELETE FROM face_records WHERE event_id = ?").bind(eventId);
  await env.DB.batch(enabled ? [setting] : [setting, dropRecords]);
}

export async function claimFaceKey(env: Env, eventId: number, keyId: string): Promise<string | null> {
  const [, current] = await env.DB.batch<{ face_key_id: string | null }>([
    env.DB.prepare("UPDATE events SET face_key_id = ? WHERE id = ? AND faces_enabled = 1 AND face_key_id IS NULL").bind(keyId, eventId),
    env.DB.prepare("SELECT face_key_id FROM events WHERE id = ? AND faces_enabled = 1").bind(eventId),
  ]);
  return current?.results[0]?.face_key_id ?? null;
}

export async function photosWithoutRecord(env: Env, eventId: number): Promise<string[]> {
  const waiting = await env.DB.prepare(
    `SELECT id FROM photos WHERE event_id = ? AND ${IS_PHOTO_SQL} AND NOT EXISTS (SELECT 1 FROM face_records WHERE photo_id = photos.id) ORDER BY created_at, rowid`,
  )
    .bind(eventId)
    .all();
  return waiting.results.map(parseId);
}

export async function saveFaceRecords(env: Env, eventId: number, keyId: string, sealed: readonly SealedPhoto[]): Promise<boolean> {
  const [current] = await env.DB.batch([
    env.DB.prepare("SELECT 1 FROM events WHERE id = ? AND faces_enabled = 1 AND face_key_id = ?").bind(eventId, keyId),
    env.DB.prepare(
      `INSERT OR IGNORE INTO face_records (photo_id, event_id, record)
        SELECT photos.id, photos.event_id, sent.value ->> 'record'
        FROM json_each(?3) AS sent
        JOIN photos ON photos.id = sent.value ->> 'photoId' AND photos.event_id = ?1
        JOIN events ON events.id = photos.event_id AND events.faces_enabled = 1 AND events.face_key_id = ?2`,
    ).bind(eventId, keyId, JSON.stringify(sealed)),
  ]);
  return current?.results.length === 1;
}

export async function faceRecordsPage(env: Env, eventId: number, viewer: FaceViewer, after: FaceCursor | null): Promise<{ photos: ListedPhoto[]; next: FaceCursor | null }> {
  const { createdAt, seq } = after ?? { createdAt: null, seq: null };
  const page = await env.DB.prepare(
    `SELECT id, rowid AS seq, created_at, (SELECT record FROM face_records WHERE photo_id = photos.id) AS record
      FROM photos
      WHERE event_id = ?1 AND ${gridVisibleSql("?3", "?2")} AND (?4 IS NULL OR created_at < ?4 OR (created_at = ?4 AND rowid < ?5))
      ORDER BY created_at DESC, rowid DESC LIMIT ?6`,
  )
    .bind(eventId, viewer.guestId, viewer.seesEveryone ? 1 : 0, createdAt, seq, PHOTOS_PER_PAGE)
    .all();
  const photos = page.results.map(parseListed);
  const last = photos.length === PHOTOS_PER_PAGE ? photos.at(-1) : undefined;
  return { photos, next: last ? { createdAt: last.createdAt, seq: last.seq } : null };
}

// False when the event has faces turned off, and then nothing is saved.
export async function saveFaceOptin(env: Env, eventId: number, guestId: string, optin: boolean): Promise<boolean> {
  const change = optin
    ? env.DB.prepare("INSERT INTO face_optins (event_id, guest_id, created_at) SELECT id, ?, ? FROM events WHERE id = ? AND faces_enabled = 1 ON CONFLICT (event_id, guest_id) DO NOTHING").bind(guestId, Date.now(), eventId)
    : env.DB.prepare("DELETE FROM face_optins WHERE event_id = (SELECT id FROM events WHERE id = ? AND faces_enabled = 1) AND guest_id = ?").bind(eventId, guestId);
  const [enabled] = await env.DB.batch([env.DB.prepare("SELECT 1 AS ok FROM events WHERE id = ? AND faces_enabled = 1").bind(eventId), change]);
  return enabled?.results.length === 1;
}

export function guestFacesStatement(env: Env, eventId: number, viewer: FaceViewer): D1PreparedStatement {
  return env.DB.prepare(
    `SELECT faces_enabled AS enabled, face_key_id AS key_id,
      EXISTS (SELECT 1 FROM face_optins WHERE event_id = ?1 AND guest_id = ?2) AS opted,
      EXISTS (SELECT 1 FROM photos WHERE event_id = ?1 AND ${gridVisibleSql("?3", "?2")}) AS has_photos
      FROM events WHERE id = ?1`,
  ).bind(eventId, viewer.guestId, viewer.seesEveryone ? 1 : 0);
}

export function guestFaces(result: D1Result): GuestFaces {
  const row = result.results[0];
  const isRow = typeof row === "object" && row !== null && "enabled" in row && "opted" in row && "key_id" in row && "has_photos" in row;
  if (!isRow) return { enabled: false, opted: false, keyId: null, hasPhotos: false };
  return { enabled: row.enabled === 1, opted: row.opted === 1, keyId: typeof row.key_id === "string" ? row.key_id : null, hasPhotos: row.has_photos === 1 };
}
