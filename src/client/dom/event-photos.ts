// The event's photos as this person's grid shows them, so they only ever get photos they may already open.

const PHOTOS_PER_PAGE = 600;

export type EventTiles = { every(): Promise<HTMLElement[]>; everyId(): Promise<string[]>; take(ids: readonly string[], show: (tiles: HTMLElement[]) => void): Promise<void> };

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

function idOf(tile: Element): string | undefined {
  return tile.querySelector<HTMLElement>("button.open")?.dataset.id;
}

export function createEventTiles(token: string): EventTiles {
  const tiles = new Map<string, HTMLElement>();
  let cursor: string | null = "";
  let lastPage: Promise<void> = Promise.resolve();

  async function loadPage(): Promise<void> {
    if (cursor === null) return;
    const after = cursor && `&after=${encodeURIComponent(cursor)}`;
    const response = await fetch(`/e/${token}?fragment=1&limit=${PHOTOS_PER_PAGE}${after}`);
    if (!response.ok) throw new Error(`The event’s photos answered ${response.status}.`);
    const page = parse(await response.text());
    for (const tile of page.querySelectorAll<HTMLElement>("#grid figure")) {
      const id = idOf(tile);
      if (id) tiles.set(id, tile);
    }
    cursor = page.getElementById("grid-end")?.dataset.cursor || null;
  }

  function nextPage(): Promise<void> {
    lastPage = lastPage.catch(() => {}).then(loadPage);
    return lastPage;
  }

  async function loadEvery(): Promise<void> {
    while (cursor !== null) await nextPage();
  }

  return {
    async every() {
      await loadEvery();
      return [...tiles.values()];
    },
    async everyId() {
      await loadEvery();
      return [...tiles.keys()];
    },
    async take(ids, show) {
      let wanted = [...ids];
      while (wanted.length > 0) {
        const ready = wanted.flatMap((id) => tiles.get(id) ?? []);
        wanted = wanted.filter((id) => !tiles.has(id));
        if (ready.length > 0) show(ready);
        if (wanted.length === 0 || cursor === null) return;
        await nextPage();
      }
    },
  };
}
