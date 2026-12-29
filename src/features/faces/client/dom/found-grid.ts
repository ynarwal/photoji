import { byId } from "../../../../client/dom/find";
import { asksToSaveData, opensWide, placeBefore } from "../_photos-im-in";

export type FoundPhoto = { id: string; saveName: string; takenAt: number };

const grid = byId("found-grid");

const tileOf = (id: string) => grid.querySelector(`button.open[data-id="${id}"]`)?.closest("figure") ?? null;

export function shownPhotos(): FoundPhoto[] {
  return [...grid.querySelectorAll<HTMLElement>("button.open")].map(({ dataset: { id = "", saveName, taken, at } }) => ({
    id,
    saveName: saveName ?? `${id.slice(0, 8)}.jpg`,
    takenAt: Number(taken ?? at),
  }));
}

function shownIds(): string[] {
  return shownPhotos().map(({ id }) => id);
}

export function isGridEmpty(): boolean {
  return grid.childElementCount === 0;
}

export function emptyGrid(): void {
  grid.replaceChildren();
}

export function keepOnly(ids: ReadonlySet<string>): void {
  for (const id of shownIds()) if (!ids.has(id)) tileOf(id)?.remove();
  openWithFirst();
}

export function addTiles(tiles: readonly HTMLElement[], order: readonly string[]): void {
  for (const tile of tiles) {
    const id = tile.querySelector<HTMLElement>("button.open")?.dataset.id;
    if (!id || tileOf(id)) continue;
    const image = tile.querySelector("img");
    image?.addEventListener("load", () => image.classList.add("loaded"), { once: true });
    const before = placeBefore(order, shownIds(), id);
    grid.insertBefore(tile, before === null ? null : tileOf(before));
  }
  openWithFirst();
}

function openWithFirst(): void {
  for (const tile of grid.children) {
    const { w, h } = tile.querySelector<HTMLElement>("button.open")?.dataset ?? {};
    const wasLeading = tile.classList.contains("leads");
    const isLeading = tile.classList.toggle("leads", tile === grid.firstElementChild && opensWide(Number(w), Number(h)));
    if (isLeading && !wasLeading) sharpen(tile);
  }
}

// Shown this wide, the thumbnail is soft. It stays until the bigger copy is decoded, and sync keeps the swap from painting an empty frame.
function sharpen(tile: Element): void {
  const shown = tile.querySelector("img");
  if (!shown || asksToSaveData(navigator)) return;
  const bigger = new Image();
  bigger.src = shown.src.replace(/\/thumb$/, "/display");
  const swap = () => {
    if (!tile.classList.contains("leads")) return;
    shown.decoding = "sync";
    shown.src = bigger.src;
  };
  bigger.decode().then(swap, () => {});
}

grid.addEventListener("click", (e) => {
  const button = e.target instanceof Element ? e.target.closest<HTMLElement>("button.open") : null;
  if (button) document.dispatchEvent(new CustomEvent("open-photo", { detail: button }));
});
