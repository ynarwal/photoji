import type { Prepared } from "./_prepare";
import { createTurns } from "./_turns";
import type { UnsentEntry } from "./_unsent";

type Store<Id> = {
  saveUnsent(file: File, album: string): Promise<Id | undefined>;
  saveCopies(id: Id, prepared: Prepared): void;
  readCopies(id: Id | undefined): Promise<Prepared | null>;
  forgetUnsent(id: Id | undefined): void;
  readUnsent(): Promise<UnsentEntry[]>;
};
type Unsent<Id> = { id: Id | undefined; file: File; album: string; prepared: Prepared | null };
type Options<Id, Item> = { store: Store<Id>; token: string; unsent: Item[] };

// Photos the phone keeps until they are sent, so they survive a reload.
export function createKeptFiles<Id, Item extends Unsent<Id>>({ store, token, unsent }: Options<Id, Item>) {
  const takeTurn = createTurns(1);
  const idsWithCopies = new Set<unknown>();

  // Sending never waits for this: it can take a while, and a phone short of space may refuse or never answer.
  // One at a time, so the photo being sent can use the store while thousands wait to be saved.
  function keep(item: Item): Promise<void> {
    return takeTurn(async () => {
      if (!unsent.includes(item)) return;
      item.id = await store.saveUnsent(item.file, item.album);
      if (unsent.includes(item)) keepCopies(item);
      else forget(item);
    });
  }

  function keepCopies({ id, prepared }: Item): void {
    if (id === undefined || !prepared) return;
    idsWithCopies.add(id);
    store.saveCopies(id, prepared);
  }

  function forget({ id }: Item): void {
    idsWithCopies.delete(id);
    store.forgetUnsent(id);
  }

  async function copiesOf({ id }: Item): Promise<Prepared | null> {
    return idsWithCopies.has(id) ? store.readCopies(id) : null;
  }

  async function readKept(): Promise<UnsentEntry[]> {
    const mine = (await store.readUnsent()).filter((entry) => entry.token === token);
    for (const { id, prepared } of mine) if (prepared) idsWithCopies.add(id);
    return mine;
  }

  return { keep, keepCopies, forget, copiesOf, readKept };
}
