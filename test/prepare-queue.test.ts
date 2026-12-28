import { describe, expect, it, vi } from "vitest";
import { createPrepareQueue, offerText, parseUploaded, progressLine, startsByItself, type Progress } from "../src/features/faces/client/_prepare-queue";

type Options = { unreadable?: string[]; getReady?: () => Promise<void>; prepare?: (id: string) => Promise<string | null>; save?: (sealed: string[]) => Promise<void> };

function setUp({ unreadable = [], getReady = async () => {}, prepare, save }: Options = {}) {
  const prepared: string[] = [];
  const saved: string[][] = [];
  const seen: Progress[] = [];
  const queue = createPrepareQueue<string>({
    getReady,
    seal: async (id) => {
      prepared.push(id);
      if (prepare) return prepare(id);
      return unreadable.includes(id) ? null : `sealed ${id}`;
    },
    save: async (sealed) => {
      await save?.(sealed);
      saved.push(sealed);
    },
    onProgress: (progress) => seen.push(progress),
  });
  return { queue, prepared, saved, seen };
}

const ids = (count: number) => Array.from({ length: count }, (_, i) => `p${i}`);
const sealed = (count: number) => ids(count).map((id) => `sealed ${id}`);

describe("getting photos ready", () => {
  it("does each once, in order, saving ten at a time and the rest at the end", async () => {
    const { queue, prepared, saved, seen } = setUp();
    await queue.add(ids(23));
    expect(prepared).toEqual(ids(23));
    expect(saved.map((batch) => batch.length)).toEqual([10, 10, 3]);
    expect(saved.flat()).toEqual(sealed(23));
    expect(seen[0]).toEqual({ ready: 0, failed: 0, total: 23, isStuck: false });
    expect(seen.at(-1)).toEqual({ ready: 23, failed: 0, total: 23, isStuck: false });
  });

  it("takes photos added while it works, and never the same one twice", async () => {
    const { queue, prepared, saved } = setUp();
    const first = queue.add(["a", "b"]);
    await Promise.all([first, queue.add(["b", "c"]), queue.add(["a"])]);
    expect(prepared).toEqual(["a", "b", "c"]);
    expect(saved.flat()).toEqual(["sealed a", "sealed b", "sealed c"]);
  });

  it("loads nothing when there is nothing to do", async () => {
    const getReady = vi.fn(async () => {});
    const { queue, seen } = setUp({ getReady });
    await queue.add([]);
    expect(getReady).not.toHaveBeenCalled();
    expect(seen).toEqual([]);
  });

  it("goes on past a photo it can't read, and saves the others", async () => {
    const { queue, saved, seen } = setUp({ unreadable: ["p1", "p2"] });
    await queue.add(ids(3));
    expect(saved).toEqual([["sealed p0"]]);
    expect(seen.at(-1)).toEqual({ ready: 1, failed: 2, total: 3, isStuck: false });
  });

  it("saves nothing when no photo could be read", async () => {
    const { queue, saved } = setUp({ unreadable: ["p0"] });
    await queue.add(["p0"]);
    expect(saved).toEqual([]);
  });
});

describe("when something stops it", () => {
  it("does unsaved photos again once saving works, and loses none", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let isDown = true;
    const { queue, saved, seen } = setUp({
      save: async () => {
        if (isDown) throw new Error("offline");
      },
    });
    await queue.add(ids(12));
    expect(seen.at(-1)).toEqual({ ready: 0, failed: 0, total: 12, isStuck: true });
    isDown = false;
    await queue.carryOn();
    expect(saved.flat()).toEqual(sealed(12));
    expect(seen.at(-1)).toEqual({ ready: 12, failed: 0, total: 12, isStuck: false });
  });

  it("keeps the photo whose copy didn't arrive, and those ready before it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let isDown = true;
    const { queue, saved } = setUp({
      prepare: async (id) => {
        if (isDown && id === "p2") throw new TypeError("Failed to fetch");
        return `sealed ${id}`;
      },
    });
    await queue.add(ids(4));
    expect(saved).toEqual([]);
    isDown = false;
    await queue.add(["p4"]);
    expect(saved.flat()).toEqual(sealed(5));
  });

  it("says so when the face models can't load, and touches no photo", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { queue, prepared, seen } = setUp({ getReady: () => Promise.reject(new Error("no models")) });
    await queue.add(ids(2));
    expect(prepared).toEqual([]);
    expect(seen).toEqual([{ ready: 0, failed: 0, total: 2, isStuck: true }]);
    expect(warned).toHaveBeenCalledWith(expect.any(String), new Error("no models"));
  });
});

describe("what the photographer is told", () => {
  it.each([
    [{ ready: 12, failed: 0, total: 340, isStuck: false }, "Getting photos ready for face search: 12 of 340. Keep this page open."],
    [{ ready: 12, failed: 1, total: 340, isStuck: true }, "Getting photos ready for face search stopped at 12 of 340. Check your connection, then reload the page to carry on."],
    [{ ready: 339, failed: 1, total: 340, isStuck: false }, "Couldn’t get 1 photo ready for face search. Guests’ phones will check it instead, which is slower."],
    [{ ready: 338, failed: 2, total: 340, isStuck: false }, "Couldn’t get 2 photos ready for face search. Guests’ phones will check them instead, which is slower."],
    [{ ready: 340, failed: 0, total: 340, isStuck: false }, null],
  ])("%j", (progress, line) => {
    expect(progressLine(progress)).toBe(line);
  });

  it("starts by itself on a computer, and on a phone asks first when it would download many photos", () => {
    expect(startsByItself(5000, false)).toBe(true);
    expect(startsByItself(30, true)).toBe(true);
    expect(startsByItself(31, true)).toBe(false);
    expect(offerText(31)).toBe("31 photos can be made ready for fast face search. This downloads a copy of each, so use wifi.");
    expect(offerText(1)).toContain("1 photo can");
  });
});

describe("a photo that has just been uploaded", () => {
  it("is taken with the copy the browser already has, when there is one", () => {
    const display = new Blob(["photo"]);
    expect(parseUploaded({ id: "a", display, tile: 5 })).toEqual({ id: "a", display });
    expect(parseUploaded({ id: "a", display: undefined })).toEqual({ id: "a", display: null });
    expect(parseUploaded({ id: "a" })).toEqual({ id: "a", display: null });
  });

  it("is left alone when the event already had the photo, so adding a folder again looks for no faces twice", () => {
    expect(parseUploaded({ id: "a", isAlreadyThere: true })).toBeNull();
    expect(parseUploaded({ id: "a", isAlreadyThere: false })).toEqual({ id: "a", display: null });
  });

  it.each([null, "a", {}, { id: 5 }])("is left alone without an id: %j", (detail) => {
    expect(parseUploaded(detail)).toBeNull();
  });
});
