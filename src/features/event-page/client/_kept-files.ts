import type { Prepared } from "./_prepare";
import type { UnsentEntry } from "./_unsent";

type Store<Id> = {
  // Rejects when the browser has no room for it.
  saveUnsent(file: File, album: string): Promise<Id | undefined>;
  saveCopies(id: Id, prepared: Prepared): void;
  readCopies(id: Id | undefined): Promise<Prepared | null>;
  forgetUnsent(id: Id | undefined): void;
  readUnsent(): Promise<UnsentEntry[]>;
};
type Unsent<Id> = { id: Id | undefined; file: File; album: string; prepared: Prepared | null };
type Options<Id, Item> = { store: Store<Id>; token: string; unsent: Item[]; onCantKeepAll?: () => void };

// A wedding's originals are 20 GB or more. Copying them all would fill the photographer's disk, so only the next ones to send are kept.
export const KEPT_MAX_BYTES = 2 * 1024 ** 3;

// Photos the phone keeps until they are sent, so they survive a reload.
export function createKeptFiles<Id, Item extends Unsent<Id>>({ store, token, unsent, onCantKeepAll }: Options<Id, Item>) {
  const idsWithCopies = new Set<unknown>();
  const waiting: Item[] = [];
  let bytesLeft = KEPT_MAX_BYTES;
  let isSaving = false;
  let hasToldCantKeepAll = false;

  function tellCantKeepAll(): void {
    if (hasToldCantKeepAll) return;
    hasToldCantKeepAll = true;
    onCantKeepAll?.();
  }

  async function save(item: Item): Promise<void> {
    try {
      item.id = await store.saveUnsent(item.file, item.album);
    } catch {
      bytesLeft = 0;
      waiting.unshift(item);
      return;
    }
    if (item.id === undefined) return;
    bytesLeft -= item.file.size;
    if (unsent.includes(item)) keepCopies(item);
    else forget(item);
  }

  // One at a time. Sending never waits for this: it can take a while, and a phone short of space may refuse or never answer.
  async function saveWaiting(): Promise<void> {
    if (isSaving) return;
    isSaving = true;
    for (let item = waiting.shift(); item; item = waiting.shift()) {
      if (!unsent.includes(item)) continue;
      if (item.file.size >= bytesLeft) {
        waiting.unshift(item);
        tellCantKeepAll();
        break;
      }
      await save(item);
    }
    isSaving = false;
  }

  function keep(item: Item): void {
    waiting.push(item);
    void saveWaiting();
  }

  function keepCopies({ id, prepared }: Item): void {
    if (id === undefined || !prepared) return;
    idsWithCopies.add(id);
    store.saveCopies(id, prepared);
  }

  function forget({ id, file }: Item): void {
    if (id === undefined) return;
    idsWithCopies.delete(id);
    store.forgetUnsent(id);
    bytesLeft += file.size;
    void saveWaiting();
  }

  async function copiesOf({ id }: Item): Promise<Prepared | null> {
    return idsWithCopies.has(id) ? store.readCopies(id) : null;
  }

  async function readKept(): Promise<UnsentEntry[]> {
    const mine = (await store.readUnsent()).filter((entry) => entry.token === token);
    for (const { id, file, prepared } of mine) {
      bytesLeft -= file.size;
      if (prepared) idsWithCopies.add(id);
    }
    return mine;
  }

  return { keep, keepCopies, forget, copiesOf, readKept };
}
