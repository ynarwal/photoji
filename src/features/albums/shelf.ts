const PRINTS_ON_AN_ALBUM = 3;
export type AlbumName = { id: number; name: string };
export type SeenPhoto = { id: string; guest: string; likes: number; isStarred: boolean; addedAt: number; albumId: number | null };

// `ref` is what opening the card asks the grid for: an album's id or a guest's name.
export type Card = { show: "album" | "highlights" | "liked" | "person"; ref: string; name: string; photos: number; prints: string[] };
export type Shelf = { albums: Card[]; people: Card[] };

export function toAlbumName(row: unknown): AlbumName {
  const hasColumns = typeof row === "object" && row !== null && "id" in row && "name" in row;
  if (!hasColumns) throw new Error("An album row is missing a column");
  const { id, name } = row;
  const hasTypes = typeof id === "number" && typeof name === "string";
  if (!hasTypes) throw new Error("An album row has a column of the wrong type");
  return { id, name };
}

export function toSeenPhoto(row: unknown): SeenPhoto {
  const hasColumns = typeof row === "object" && row !== null && "id" in row && "guest" in row && "likes" in row && "starred" in row && "added_at" in row && "album_id" in row;
  if (!hasColumns) throw new Error("An album photo row is missing a column");
  const { id, guest, likes, starred, added_at: addedAt, album_id: albumId } = row;
  const hasTypes = typeof id === "string" && typeof guest === "string" && typeof likes === "number" && typeof addedAt === "number" && (albumId === null || typeof albumId === "number");
  if (!hasTypes) throw new Error("An album photo row has a column of the wrong type");
  return { id, guest, likes, isStarred: starred === 1, addedAt, albumId };
}

// Most liked first, then newest, then by id, which plain comparison sorts the way SQLite does.
function byLikes(a: SeenPhoto, b: SeenPhoto): number {
  return b.likes - a.likes || b.addedAt - a.addedAt || (a.id < b.id ? -1 : 1);
}

function byGuest(photos: SeenPhoto[]): Map<string, SeenPhoto[]> {
  const groups = new Map<string, SeenPhoto[]>();
  for (const photo of photos) {
    const group = groups.get(photo.guest);
    if (group) group.push(photo);
    else groups.set(photo.guest, [photo]);
  }
  return groups;
}

// Every card counts and shows only what the grid would show this viewer: three prints for an album, one for a person.
export function shelfOf(names: AlbumName[], seen: SeenPhoto[]): Shelf {
  const bestFirst = [...seen].sort(byLikes);
  const card = (show: Card["show"], ref: string, name: string, photos: SeenPhoto[]): Card => {
    const prints = photos.slice(0, show === "person" ? 1 : PRINTS_ON_AN_ALBUM);
    return { show, ref, name, photos: photos.length, prints: prints.map((photo) => photo.id) };
  };
  const made = names.map(({ id, name }) => card("album", String(id), name, bestFirst.filter((photo) => photo.albumId === id)));
  const highlights = card("highlights", "", "Highlights", bestFirst.filter((photo) => photo.isStarred));
  const liked = card("liked", "", "Most liked", bestFirst.filter((photo) => photo.likes > 0));
  const sorted = [highlights, liked].filter((it) => it.photos > 0);
  const people = [...byGuest(bestFirst)].map(([guest, photos]) => card("person", guest, guest, photos));
  return { albums: [...made, ...sorted], people: people.sort((a, b) => b.photos - a.photos || a.name.localeCompare(b.name, undefined, { numeric: true }) || (a.name < b.name ? -1 : 1)) };
}
