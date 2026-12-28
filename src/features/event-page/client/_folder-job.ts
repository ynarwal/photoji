// A folder the photographer added, which carries on after the page is closed: what is left of it, and what the page says about it.
import { countedPhotos } from "../../../core/counted-photos";
import { fileKey, type PickedFile } from "./_picked-files";

// `keys` are the photos that were in the folder when it was added.
export type FolderJob<Handle> = { id: string; token: string; handle: Handle; name: string; album: string; keys: string[] };
// Photos sent from this browser: each file's key, and the id its photo got. A photo the photographer took out of the queue has no id.
export type SentPhotos = ReadonlyMap<string, string>;
export type ListedPhoto = { id: string; album: string };

export function keysLeft({ keys }: { keys: string[] }, sent: SentPhotos): string[] {
  return keys.filter((key) => !sent.has(key));
}

// Only photos that were in the folder when it was added carry on, so nothing put there since is shared by surprise.
export function photosToCarryOn<T extends PickedFile>(left: string[], inFolder: T[]): { photos: T[]; gone: ReadonlySet<string> } {
  const gone = new Set(left);
  const photos = inFolder.filter((file) => gone.delete(fileKey(file)));
  return { photos, gone };
}

// Leaves out files this browser has sent whose photos are still in the event, so adding a folder again sends only the rest.
// A photo outside every album still goes through, because sending it again files it in the chosen one.
export function withoutUploaded<T extends PickedFile>(files: T[], { sent, inEvent, album }: { sent: SentPhotos; inEvent: ListedPhoto[]; album: string }): T[] {
  const albumOf = new Map(inEvent.map((photo) => [photo.id, photo.album]));
  return files.filter((file) => {
    const inAlbum = albumOf.get(sent.get(fileKey(file)) ?? "");
    const isInEvent = inAlbum !== undefined;
    const needsFiling = album !== "" && inAlbum === "";
    return !isInEvent || needsFiling;
  });
}

export function leftWords({ name, left }: { name: string; left: number }): string {
  return `${countedPhotos(left)} from “${name}” ${left === 1 ? "isn’t" : "aren’t"} uploaded yet.`;
}

export function goneWords({ name, gone }: { name: string; gone: number }): string {
  return `${countedPhotos(gone)} in “${name}” moved or changed. Add the folder again to upload ${gone === 1 ? "it" : "them"}.`;
}

export function cantReachWords(name: string): string {
  return `Couldn’t open “${name}”. If it’s on a drive or card, connect it, then press Continue.`;
}
