import { earlyRead } from "../../core/early-reads";
import { LIKE_COUNT_SQL } from "../../core/photos";
import { gridVisibleSql } from "../../core/reveal";
import { toAlbumName, toSeenPhoto, type AlbumName, type SeenPhoto } from "./shelf";

type AlbumsViewer = { guestId: string | null; seesEveryone: boolean };

export const albumNames = earlyRead(loadAlbumNames);
export const albumPhotos = earlyRead(loadAlbumPhotos);

async function loadAlbumNames(env: Env, eventId: number): Promise<AlbumName[]> {
  const rows = await env.DB.prepare("SELECT id, name FROM albums WHERE event_id = ? ORDER BY id").bind(eventId).all();
  return rows.results.map(toAlbumName);
}

async function loadAlbumPhotos(env: Env, eventId: number, viewer: AlbumsViewer, hasLikes: boolean): Promise<SeenPhoto[]> {
  const rows = await env.DB.prepare(
    `SELECT id, guest_name AS guest, created_at AS added_at, album_id, starred_at IS NOT NULL AS starred, CASE WHEN ?4 = 1 THEN ${LIKE_COUNT_SQL} ELSE 0 END AS likes
    FROM photos WHERE event_id = ?1 AND ${gridVisibleSql("?2", "?3")}`,
  )
    .bind(eventId, viewer.seesEveryone ? 1 : 0, viewer.guestId, hasLikes ? 1 : 0)
    .all();
  return rows.results.map(toSeenPhoto);
}
