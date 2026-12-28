import { describe, expect, it } from "vitest";
import { afterClosing, uploadDetail } from "../src/features/event-page/client/_upload-detail";
import { LAPTOP_SCREEN } from "../src/features/event-page/short-screen";
import { EVENT_PAGE_CSS } from "../src/features/event-page/styles";

const counts = (some: { total: number; finished?: number; failed?: number; blocked?: number; waitingForRoom?: number }) => ({ finished: 0, failed: 0, blocked: 0, waitingOnLimit: false, ...some });
const inFolder = { id: undefined, isInKeptFolder: true };
const kept = { id: 1, isInKeptFolder: false };
const notKept = { id: undefined, isInKeptFolder: false };

describe("the line under a big upload", () => {
  it("counts what is left, what was uploaded earlier and what failed", () => {
    expect(uploadDetail(counts({ total: 2000, finished: 1243, failed: 1, blocked: 1 }), 1200, "continue")).toEqual({
      counts: "755 left, 1,200 uploaded earlier, 2 didn’t upload",
      advice: "If you close this page, open it again and press Continue.",
    });
    expect(uploadDetail(counts({ total: 20 }), 0, "by itself")).toEqual({ counts: "20 left", advice: "If you close this page, the upload carries on when you open it again." });
    expect(uploadDetail(counts({ total: 20 }), 0, "stay")!.advice).toBe("Keep this page open. If it closes, add the same photos again: the ones already uploaded are skipped.");
  });

  it("counts photos waiting for room as left, since they are still to be sent", () => {
    expect(uploadDetail(counts({ total: 2000, finished: 200, failed: 1800, waitingForRoom: 1800 }), 0, "continue")!.counts).toBe("1,800 left");
    expect(uploadDetail(counts({ total: 2000, finished: 200, failed: 1795, blocked: 5, waitingForRoom: 1790 }), 0, "continue")!.counts).toBe("1,790 left, 10 didn’t upload");
  });

  it("stays away for a few photos, and once nothing is left", () => {
    expect(uploadDetail(counts({ total: 19 }), 0, "stay")).toBeNull();
    expect(uploadDetail(counts({ total: 2000, finished: 1999, failed: 1 }), 0, "stay")).toBeNull();
  });
});

describe("what happens to the photos left if the page closes", () => {
  it("carries on after a press of Continue when they are in a folder the browser can open again", () => {
    expect(afterClosing([inFolder, inFolder])).toBe("continue");
    expect(afterClosing([inFolder, kept])).toBe("continue");
  });

  it("carries on by itself when the browser has a copy of each", () => {
    expect(afterClosing([kept, kept])).toBe("by itself");
  });

  it("stops when even one photo is in neither", () => {
    expect(afterClosing([inFolder, kept, notKept])).toBe("stay");
  });
});

it("puts the counts and the unfinished folder above the status, and leaves the counts off a phone", () => {
  expect(EVENT_PAGE_CSS).toMatch(/#carry-on, #room, #upload-detail \{ order: -1;/);
  expect(EVENT_PAGE_CSS).toMatch(/#upload-detail \{ display: none;/);
  expect(EVENT_PAGE_CSS).toContain(`@media ${LAPTOP_SCREEN} { #upload-detail:not([hidden]) { display: block; } }`);
});
