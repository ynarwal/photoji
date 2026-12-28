import { describe, expect, it } from "vitest";
import { createKeptFiles, KEPT_MAX_BYTES } from "../src/features/event-page/client/_kept-files";
import type { Prepared } from "../src/features/event-page/client/_prepare";
import type { UnsentEntry } from "../src/features/event-page/client/_unsent";

const TOKEN = "tok";
const blob = new Blob(["p"]);
const PREPARED: Prepared = { original: blob, originalName: "a.jpg", thumb: blob, display: blob, width: 40, height: 30 };

type Item = { id: number | string | undefined; file: File; album: string; prepared: Prepared | null };
const photo = (name: string, prepared: Prepared | null = null): Item => ({ id: undefined, file: new File(["p"], name), album: "", prepared });

function setUp(unsent: Item[], stored: UnsentEntry[] = []) {
  const calls: string[] = [];
  const saves: (() => void)[] = [];
  const store = {
    saveUnsent(file: File) {
      calls.push(`save ${file.name}`);
      return new Promise<string>((resolve) => saves.push(() => resolve(`id of ${file.name}`)));
    },
    saveCopies: (id: number | string) => void calls.push(`copies of ${id}`),
    async readCopies(id: number | string | undefined) {
      calls.push(`read ${id}`);
      return PREPARED;
    },
    forgetUnsent: (id: number | string | undefined) => void calls.push(`forget ${id}`),
    readUnsent: async () => stored,
  };
  const finishSave = async () => {
    saves.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { calls, finishSave, kept: createKeptFiles<number | string, Item>({ store, token: TOKEN, unsent }) };
}

describe("keeping thousands of photos until they are sent", () => {
  it("saves one at a time, so sending never waits behind the whole folder", async () => {
    const unsent = [photo("a"), photo("b"), photo("c")];
    const { calls, finishSave, kept } = setUp(unsent);
    for (const item of unsent) void kept.keep(item);
    await Promise.resolve();
    expect(calls).toEqual(["save a"]);
    await finishSave();
    expect(calls).toEqual(["save a", "save b"]);
  });

  it("skips a photo that was sent before its turn", async () => {
    const [a, b, c] = [photo("a"), photo("b"), photo("c")];
    const unsent = [a, b, c];
    const { calls, finishSave, kept } = setUp(unsent);
    for (const item of [a, b, c]) void kept.keep(item);
    unsent.splice(1, 1);
    await finishSave();
    expect(calls).toEqual(["save a", "save c"]);
  });

  it("forgets a photo that was sent while it was being saved", async () => {
    const a = photo("a");
    const unsent = [a];
    const { calls, finishSave, kept } = setUp(unsent);
    void kept.keep(a);
    unsent.pop();
    await finishSave();
    expect(calls).toEqual(["save a", "forget id of a"]);
  });

  it("reads copies back only for a photo that has some", async () => {
    const [fresh, ready] = [photo("fresh"), photo("ready", PREPARED)];
    const { calls, finishSave, kept } = setUp([fresh, ready]);
    void kept.keep(fresh);
    void kept.keep(ready);
    await finishSave();
    await finishSave();
    expect(await kept.copiesOf(fresh)).toBeNull();
    expect(await kept.copiesOf(ready)).toBe(PREPARED);
    expect(calls).toEqual(["save fresh", "save ready", "copies of id of ready", "read id of ready"]);
  });

  it("brings back this event's photos after a reload, with the copies made before it", async () => {
    const entry = (id: number, token: string, prepared: Prepared | null): UnsentEntry => ({ id, token, file: new File(["p"], `${id}`), album: "", prepared });
    const { kept } = setUp([], [entry(1, TOKEN, PREPARED), entry(2, "another", null), entry(3, TOKEN, null)]);
    expect((await kept.readKept()).map(({ id }) => id)).toEqual([1, 3]);
    expect(await kept.copiesOf({ ...photo("1"), id: 1 })).toBe(PREPARED);
    expect(await kept.copiesOf({ ...photo("3"), id: 3 })).toBeNull();
  });
});

describe("a browser that can't keep every photo", () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const sized = (name: string, size: number): Item => {
    const item = photo(name);
    Object.defineProperty(item.file, "size", { value: size });
    return item;
  };

  function setUpStore(unsent: Item[], hasRoom: () => boolean = () => true) {
    const saved: string[] = [];
    let timesTold = 0;
    const store = {
      async saveUnsent(file: File) {
        if (!hasRoom()) throw new DOMException("full", "QuotaExceededError");
        saved.push(file.name);
        return file.name;
      },
      saveCopies: () => {},
      readCopies: async () => null,
      forgetUnsent: (id: number | string | undefined) => void saved.splice(saved.indexOf(String(id)), 1),
      readUnsent: async () => [],
    };
    const kept = createKeptFiles<number | string, Item>({ store, token: TOKEN, unsent, onCantKeepAll: () => timesTold++ });
    return { saved, kept, timesTold: () => timesTold };
  }

  it("says so once when it runs out of room, and saves the next photo when one has been sent", async () => {
    const unsent = [photo("a"), photo("b"), photo("c"), photo("d")];
    let room = 2;
    const { saved, kept, timesTold } = setUpStore(unsent, () => room-- > 0);
    for (const item of unsent) kept.keep(item);
    await settle();
    expect(saved).toEqual(["a", "b"]);
    expect(timesTold()).toBe(1);

    room = 5;
    kept.forget(unsent.shift()!);
    kept.forget(unsent.shift()!);
    await settle();
    expect(saved).toEqual(["c"]);
    expect(timesTold()).toBe(1);
  });

  it("copies only the next 2 GB of a wedding, so the photographer's disk doesn't fill up", async () => {
    const each = KEPT_MAX_BYTES / 4 + 1;
    const unsent = ["a", "b", "c", "d", "e"].map((name) => sized(name, each));
    const { saved, kept, timesTold } = setUpStore(unsent);
    for (const item of unsent) kept.keep(item);
    await settle();
    expect(saved).toEqual(["a", "b", "c"]);
    expect(timesTold()).toBe(1);

    kept.forget(unsent.shift()!);
    await settle();
    expect(saved).toEqual(["b", "c", "d"]);
  });
});
