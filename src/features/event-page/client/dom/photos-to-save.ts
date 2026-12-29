import { createEventTiles } from "../../../../client/dom/event-photos";
import type { KeptPhoto } from "../../../../client/dom/share-turns";

export type PhotosToSave = { photos: KeptPhoto[]; waiting: number };

// A zip has no photo that still waits for the host's approval, so nothing else saves one either.
function photosToSave(tiles: readonly HTMLElement[]): PhotosToSave {
  const approved = tiles.filter((tile) => tile.dataset.pending !== "1");
  const photos = approved.flatMap((tile) => {
    const { id, saveName } = tile.querySelector<HTMLElement>("button.open")?.dataset ?? {};
    return id ? [{ id, saveName: saveName ?? `${id.slice(0, 8)}.jpg` }] : [];
  });
  return { photos, waiting: tiles.length - approved.length };
}

export async function everyPhoto(token: string): Promise<PhotosToSave> {
  const { photos } = photosToSave(await createEventTiles(token).every());
  return { photos, waiting: 0 };
}

export function pickedPhotos(ids: readonly string[]): PhotosToSave {
  const tiles = [...document.querySelectorAll<HTMLElement>("#grid figure")];
  return photosToSave(tiles.filter((tile) => ids.includes(tile.querySelector<HTMLElement>("button.open")?.dataset.id ?? "")));
}
