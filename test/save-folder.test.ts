import { describe, expect, it } from "vitest";
import { LockedError } from "../src/client/_photo-answer";
import { fileNames, saveToFolder, savedWords, savingLabel, type FolderWork } from "../src/features/event-page/client/_save-folder";

const photos = Array.from({ length: 12 }, (_, i) => ({ id: `id-${i}`, saveName: `party-${i}.jpg` }));
const named = (name: string) => Object.assign(new Error(name), { name });

function folderWith(names: string[], overrides: Partial<FolderWork<string>> = {}) {
  const files = new Map(names.map((name) => [name, "already"]));
  const waits: number[] = [];
  const fetched: string[] = [];
  const work: FolderWork<string> = {
    has: async (name) => files.has(name),
    async fetch({ id }) {
      fetched.push(id);
      return { body: `photo ${id}` };
    },
    async write(name, body) {
      files.set(name, body);
    },
    async wait(ms) {
      waits.push(ms);
    },
    ...overrides,
  };
  return { files, waits, fetched, work };
}

const run = (work: FolderWork<string>, stop = new AbortController()) => saveToFolder({ photos, work, stop, onProgress: () => {}, onTrouble: () => {} });

describe("saving photos to a folder", () => {
  it("writes every photo as its own file, four at a time", async () => {
    let running = 0;
    let most = 0;
    const { files, work } = folderWith([], {
      async write(name, body) {
        most = Math.max(most, ++running);
        await Promise.resolve();
        files.set(name, body);
        running--;
      },
    });
    expect(await run(work)).toEqual({ ending: "done", total: 12, saved: 12, already: 0, missing: 0, arriving: 0 });
    expect([...files.keys()].sort()).toEqual(photos.map((photo) => photo.saveName).sort());
    expect(most).toBe(4);
  });

  it("carries on in the same folder without fetching or touching what is there", async () => {
    const { files, fetched, work } = folderWith(["party-0.jpg", "party-5.jpg"]);
    expect(await run(work)).toMatchObject({ ending: "done", saved: 10, already: 2 });
    expect(fetched).not.toContain("id-0");
    expect(files.get("party-5.jpg")).toBe("already");
  });

  it("counts photos deleted meanwhile, or still arriving, and saves the rest", async () => {
    const { work } = folderWith([]);
    const { fetch } = work;
    work.fetch = async (photo, signal) => (photo.id === "id-3" ? "missing" : photo.id === "id-4" ? "arriving" : fetch(photo, signal));
    expect(await run(work)).toMatchObject({ ending: "done", saved: 10, missing: 1, arriving: 1 });
  });

  it("tries a photo again when the network drops, then goes on", async () => {
    let failures = 2;
    const { files, waits, work } = folderWith([], {
      async write(name, body) {
        if (name === "party-1.jpg" && failures-- > 0) throw new TypeError("network error");
        files.set(name, body);
      },
    });
    expect(await run(work)).toMatchObject({ ending: "done", saved: 12 });
    expect(waits).toEqual([1000, 4000]);
  });

  it.each([
    ["offline", new TypeError("Failed to fetch")],
    ["disk-full", named("QuotaExceededError")],
    ["folder-gone", named("NotFoundError")],
    ["not-allowed", named("NotAllowedError")],
    ["locked", new LockedError("locked")],
  ])("stops and says %s, keeping what was saved", async (ending, error) => {
    const { files, work } = folderWith([], {
      async write(name, body) {
        if (name === "party-6.jpg") throw error;
        files.set(name, body);
      },
    });
    const troubles: unknown[] = [];
    const result = await saveToFolder({ photos, work, stop: new AbortController(), onProgress: () => {}, onTrouble: (reason) => troubles.push(reason) });
    expect(result.ending).toBe(ending);
    expect(result.saved).toBe(files.size);
    expect(troubles).toEqual([error]);
  });

  it("starts nothing after a full disk, and doesn't try it again", async () => {
    const { waits, fetched, work } = folderWith([], { write: () => Promise.reject(named("QuotaExceededError")) });
    expect(await run(work)).toMatchObject({ ending: "disk-full", saved: 0 });
    expect(fetched).toHaveLength(4);
    expect(waits).toEqual([]);
  });

  it("stops when asked, without calling it a failure", async () => {
    const stop = new AbortController();
    const { work } = folderWith([], {
      async write(name) {
        if (name === "party-4.jpg") {
          stop.abort();
          throw named("AbortError");
        }
      },
    });
    const result = await run(work, stop);
    expect(result.ending).toBe("stopped");
    expect(result.saved).toBeLessThan(12);
  });

  it("tells how far it is after each photo", async () => {
    const seen: number[] = [];
    await saveToFolder({ photos, work: folderWith(["party-0.jpg"]).work, stop: new AbortController(), onProgress: (done) => seen.push(done), onTrouble: () => {} });
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
});

describe("the files' names", () => {
  it("stay as they are when they differ", () => {
    expect(fileNames(photos.slice(0, 2))).toEqual(photos.slice(0, 2));
  });

  it("take the whole id when two would be the same file, whatever the capitals", () => {
    const twins = [
      { id: "0a1b2c3d-1111", saveName: "party-0a1b2c3d.jpg" },
      { id: "0a1b2c3d-2222", saveName: "Party-0a1b2c3d.jpg" },
      { id: "ffffffff-3333", saveName: "party-ffffffff.jpg" },
    ];
    expect(fileNames(twins).map((photo) => photo.saveName)).toEqual(["party-0a1b2c3d-0a1b2c3d-1111.jpg", "Party-0a1b2c3d-0a1b2c3d-2222.jpg", "party-ffffffff.jpg"]);
  });
});

describe("what the page says", () => {
  const result = { ending: "done", total: 500, saved: 480, already: 0, missing: 0, arriving: 0 } as const;

  it("counts while it saves", () => {
    expect(savingLabel(0, 5000)).toBe("Saving 0 of 5,000");
  });

  it("says how many it saved, what was there before and what was left out", () => {
    expect(savedWords({ ...result, total: 480 })).toBe("Saved 480 photos to the folder.");
    expect(savedWords({ ...result, total: 1, saved: 1 })).toBe("Saved 1 photo to the folder.");
    expect(savedWords({ ...result, already: 20 })).toBe("Saved 480 photos to the folder. 20 were already there.");
    expect(savedWords({ ...result, saved: 0, already: 500 })).toBe("All 500 photos were already in the folder.");
    expect(savedWords({ ...result, saved: 498, missing: 2 })).toBe("Saved 498 photos to the folder. 2 photos were left out, because the event no longer has them.");
    expect(savedWords({ ...result, total: 2, saved: 0, missing: 2 })).toBe("2 photos were left out, because the event no longer has them.");
  });

  it("says what stopped it, how far it got and how to carry on", () => {
    const partway = { ...result, saved: 100, already: 20 };
    expect(savedWords({ ...partway, ending: "stopped" })).toBe("Stopped. The folder has 120 of 500 photos. To carry on, save to the same folder again.");
    expect(savedWords({ ...partway, ending: "disk-full" })).toBe("The disk is full. The folder has 120 of 500 photos. Free up some space, then save to the same folder again to carry on.");
    expect(savedWords({ ...partway, ending: "offline" })).toBe("The connection was lost. The folder has 120 of 500 photos. Check your signal, then save to the same folder again to carry on.");
    expect(savedWords({ ...partway, ending: "folder-gone" })).toBe("The folder was moved or deleted. Choose a folder and save again.");
    expect(savedWords({ ...partway, ending: "not-allowed" })).toBe("The browser stopped this page from saving to the folder. The folder has 120 of 500 photos. Save to the same folder again and allow it to carry on.");
    expect(savedWords({ ...partway, ending: "locked" })).toBe("The event is asking for its password or your invitation again. The folder has 120 of 500 photos. Reload the page, then save to the same folder again to carry on.");
    expect(savedWords({ ...partway, ending: "failed" })).toBe("Something went wrong while saving. The folder has 120 of 500 photos. Save to the same folder again to carry on, or download the zip.");
  });
});
