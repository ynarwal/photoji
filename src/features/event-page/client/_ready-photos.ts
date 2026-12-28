// Gets the next photos ready while others are sending: makes their copies, and asks whether the event already has them.
import { ConverterMissing, FileGone, type Prepared } from "./_prepare";
import type { Saved } from "./dom/photo-details";

export type Readiness = {
  prepared: Prepared | null;
  prepareFailure: "unreadable" | "no converter" | "file gone" | null;
  knownCheck: "not asked" | "asking" | "answered";
  known: Saved | null;
};
type Queued = Readiness & { state: string };

export const NOT_READY: Readiness = { prepared: null, prepareFailure: null, knownCheck: "not asked", known: null };

const MOST_AT_ONCE = 4;

// A phone makes one photo's copies at a time, because each full-size photo takes about 100 MB of memory while it is open.
export function preparedAtOnce({ cores, hasMouse }: { cores: number; hasMouse: boolean }): number {
  if (!hasMouse) return 1;
  return Math.min(MOST_AT_ONCE, Math.max(1, Math.floor(cores / 2)));
}

type Options<Item> = {
  unsent: Item[];
  makeCopies(item: Item): Promise<Prepared>;
  findKnown(item: Item, original: Blob): Promise<Saved | null>;
  onPrepared(item: Item): void;
  onUnreadable(item: Item): void;
  isOnline(): boolean;
  onChange(): void;
  atOnce?: number;
};

export function isReady(item: Readiness): boolean {
  return item.prepareFailure !== null || (item.prepared !== null && item.knownCheck === "answered");
}

function failureOf(error: unknown): Readiness["prepareFailure"] {
  if (error instanceof ConverterMissing) return "no converter";
  return error instanceof FileGone ? "file gone" : "unreadable";
}

function isQueued({ state }: Queued): boolean {
  return state === "waiting";
}

export function createReadyPhotos<Item extends Queued>({ unsent, makeCopies, findKnown, onPrepared, onUnreadable, isOnline, onChange, atOnce = 1 }: Options<Item>): () => void {
  const preparing = new Set<Item>();
  const mostWaiting = atOnce + 1;

  // Prepared photos hold memory until they are sent, so only a few wait for their upload.
  function fillPrepared(): void {
    const readyCount = unsent.filter((i) => i.prepared && isQueued(i)).length;
    const room = Math.min(atOnce - preparing.size, mostWaiting - readyCount - preparing.size);
    for (let i = 0; i < room; i++) {
      const next = unsent.find((item) => isQueued(item) && !item.prepared && !item.prepareFailure && !preparing.has(item));
      if (!next) return;
      preparing.add(next);
      void prepareNext(next).then(() => {
        preparing.delete(next);
        onChange();
      });
    }
  }

  async function prepareNext(item: Item): Promise<void> {
    try {
      item.prepared = await makeCopies(item);
    } catch (err) {
      item.prepareFailure = failureOf(err);
      onUnreadable(item);
      return;
    }
    onPrepared(item);
  }

  function askAboutNext(): void {
    if (!isOnline()) return;
    const next = unsent.filter((i) => isQueued(i) && i.prepared).slice(0, mostWaiting);
    for (const item of next) {
      if (item.prepared && item.knownCheck === "not asked") void askIfKnown(item, item.prepared.original);
    }
  }

  async function askIfKnown(item: Item, original: Blob): Promise<void> {
    item.knownCheck = "asking";
    item.known = await findKnown(item, original);
    item.knownCheck = isOnline() ? "answered" : "not asked";
    onChange();
  }

  return () => {
    fillPrepared();
    askAboutNext();
  };
}
