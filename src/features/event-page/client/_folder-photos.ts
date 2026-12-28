import { countedPhotos } from "../../../core/counted-photos";
import { IMAGE_TYPES } from "../../../core/photos";
import { isHeic, type NamedFile } from "./_prepare";

type FolderPhotos<T> = { photos: T[]; skipped: number };

const isHidden = ({ name }: NamedFile) => name.startsWith(".");

// A folder holds more than photos, so what the event can't take is left out and counted. Hidden files, like the ._ copies on camera cards, aren't worth a mention.
export function photosInFolder<T extends NamedFile>(files: T[]): FolderPhotos<T> {
  const visible = files.filter((file) => !isHidden(file));
  const photos = visible.filter((file) => IMAGE_TYPES.has(file.type) || isHeic(file));
  return { photos, skipped: visible.length - photos.length };
}

export function folderNote({ photos, skipped }: FolderPhotos<unknown>): string | null {
  if (photos.length === 0) return "No photos to add in there. Export RAW files as JPEG first.";
  if (skipped === 0) return null;
  const others = skipped === 1 ? "1 other file was" : `${skipped.toLocaleString("en")} other files were`;
  return `Adding ${countedPhotos(photos.length)}. ${others} skipped, such as RAW files and videos.`;
}

// Browsers list a dropped folder a hundred or so files at a time, and an empty list is the end.
export async function readWholeFolder<T>(readSome: () => Promise<T[]>): Promise<T[]> {
  const all: T[] = [];
  for (let some = await readSome(); some.length > 0; some = await readSome()) {
    for (const item of some) all.push(item);
  }
  return all;
}
