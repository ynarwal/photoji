import { byId } from "../../../../client/dom/find";
import { placeBefore } from "../_photos-im-in";
import { tilesFor } from "./event-photos";

const grid = byId("found-grid");

const tileOf = (id: string) => grid.querySelector(`button.open[data-id="${id}"]`)?.closest("figure") ?? null;

export function shownIds(): string[] {
  return [...grid.querySelectorAll<HTMLElement>("button.open")].map((button) => button.dataset.id ?? "");
}

export function isGridEmpty(): boolean {
  return grid.childElementCount === 0;
}

export function showOnly(tiles: readonly HTMLElement[]): void {
  grid.replaceChildren(...tiles);
}

export function keepOnly(ids: ReadonlySet<string>): void {
  for (const id of shownIds()) if (!ids.has(id)) tileOf(id)?.remove();
}

export async function addTiles(token: string, ids: readonly string[], order: readonly string[], isCurrent: () => boolean): Promise<void> {
  const tiles = await tilesFor(token, ids);
  if (!isCurrent()) return;
  for (const tile of tiles) {
    const id = tile.querySelector<HTMLElement>("button.open")?.dataset.id;
    if (!id) continue;
    const before = placeBefore(order, shownIds(), id);
    grid.insertBefore(tile, before === null ? null : tileOf(before));
  }
}

grid.addEventListener("click", (e) => {
  const button = e.target instanceof Element ? e.target.closest<HTMLElement>("button.open") : null;
  if (button) document.dispatchEvent(new CustomEvent("open-photo", { detail: button }));
});
