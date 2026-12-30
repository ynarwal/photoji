import { SHARED_SQL } from "../../core/reveal";
import type { Favourite, Favourites, Person } from "./views";

export const PEOPLE_LISTED = 300;

type LikedPhoto = Favourite & { likerName: string; likedAt: number };

function wrongColumn(): never {
  throw new Error("A like has a column of the wrong type");
}

function parsePerson({ key, name, photos }: Record<string, unknown>): Person {
  const isPerson = typeof key === "string" && typeof name === "string" && typeof photos === "number";
  return isPerson ? { key, name, photos } : wrongColumn();
}

function parseLikedPhoto({ id, original_name: fileName, guest_name: likerName, liked_at: likedAt }: Record<string, unknown>): LikedPhoto {
  const isFavourite = typeof id === "string" && (fileName === null || typeof fileName === "string");
  const hasLiker = typeof likerName === "string" && typeof likedAt === "number";
  return isFavourite && hasLiker ? { id, fileName, likerName, likedAt } : wrongColumn();
}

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
    .all();
  return results.map(parsePerson);
}

export async function loadFavourites(env: Env, eventId: number, personKey: string): Promise<Favourites | null> {
  const { results } = await env.DB.prepare(
    `SELECT photos.id, photos.original_name, guest_likes.guest_name, guest_likes.created_at AS liked_at
      FROM photos JOIN guest_likes ON guest_likes.photo_id = photos.id WHERE photos.event_id = ?1 AND ${SHARED_SQL}
      AND substr(guest_likes.guest_id, 1, 13) = ?2 ORDER BY photos.created_at, photos.rowid`,
  )
    .bind(eventId, personKey)
    .all();
  const photos = results.map(parseLikedPhoto);
  const [first] = photos;
  if (!first) return null;
  const latest = photos.reduce((a, b) => (b.likedAt > a.likedAt ? b : a), first);
  return { name: latest.likerName, photos };
}
