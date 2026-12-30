import type { GuestLikesRow, PhotosRow } from "../../core/db-rows.generated";
import { SHARED_SQL } from "../../core/reveal";
import type { Favourites, Person } from "./views";

export const PEOPLE_LISTED = 300;

export function anyFavouriteStatement(env: Env, eventId: number): D1PreparedStatement {
  return env.DB.prepare(`SELECT 1 FROM photos JOIN guest_likes ON guest_likes.photo_id = photos.id WHERE photos.event_id = ? AND ${SHARED_SQL} LIMIT 1`).bind(eventId);
}

// Whole guest ids stay out of pages and addresses, because anyone holding one sees that guest's own photos.
// With one MAX, SQLite takes guest_name from the row that has it: the name they had at their latest like.
export async function loadPeople(env: Env, eventId: number): Promise<Person[]> {
  const { results } = await env.DB.prepare(
    `SELECT substr(guest_likes.guest_id, 1, 13) AS key, guest_likes.guest_name AS name, COUNT(*) AS photos, MAX(guest_likes.created_at)
      FROM photos JOIN guest_likes ON guest_likes.photo_id = photos.id WHERE photos.event_id = ? AND ${SHARED_SQL}
      GROUP BY guest_likes.guest_id ORDER BY COUNT(*) DESC, guest_likes.guest_name, guest_likes.guest_id LIMIT ?`,
  )
    .bind(eventId, PEOPLE_LISTED)
    .all<Person>();
  return results.map(({ key, name, photos }) => ({ key, name, photos }));
}

export async function loadFavourites(env: Env, eventId: number, personKey: string): Promise<Favourites | null> {
  const { results } = await env.DB.prepare(
    `SELECT photos.id, photos.original_name, guest_likes.guest_name, guest_likes.created_at AS liked_at
      FROM photos JOIN guest_likes ON guest_likes.photo_id = photos.id WHERE photos.event_id = ?1 AND ${SHARED_SQL}
      AND substr(guest_likes.guest_id, 1, 13) = ?2 ORDER BY photos.created_at, photos.rowid`,
  )
    .bind(eventId, personKey)
    .all<Pick<PhotosRow, "id" | "original_name"> & Pick<GuestLikesRow, "guest_name"> & { liked_at: number }>();
  const [first] = results;
  if (!first) return null;
  const latest = results.reduce((a, b) => (b.liked_at > a.liked_at ? b : a), first);
  return { name: latest.guest_name, photos: results.map((row) => ({ id: row.id, fileName: row.original_name })) };
}
