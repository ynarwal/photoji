import { describe, expect, it } from "vitest";
import { photoAnswer } from "../src/client/_photo-answer";
import { countLeftOut, fetchingLabel, leftOutText, nextTurn, readyLabel, sharedName, shareTurnLabel } from "../src/client/_share-turns";

describe("sharing the photos in turns", () => {
  const found = Array.from({ length: 23 }, (_, i) => `photo-${i}`);
  const label = (ids: string[], handedOver: string[]) => shareTurnLabel("Share", nextTurn(ids, new Set(handedOver)));

  it("hands over ten at a time, then the rest, then starts again", () => {
    expect(nextTurn(found, new Set()).ids).toEqual(found.slice(0, 10));
    expect(nextTurn(found, new Set(found.slice(0, 10))).ids).toEqual(found.slice(10, 20));
    expect(nextTurn(found, new Set(found.slice(0, 20))).ids).toEqual(found.slice(20));
    expect(nextTurn(found, new Set(found)).ids).toEqual(found.slice(0, 10));
  });

  it("says which photos the next tap shares", () => {
    expect(label(found, [])).toBe("Share 10 of 23");
    expect(label(found, found.slice(0, 10))).toBe("Share the next 10");
    expect(label(found, found.slice(0, 20))).toBe("Share the last 3");
    expect(label(found, found.slice(0, 22))).toBe("Share the last one");
    expect(label(found, found)).toBe("Share 10 of 23");
    expect(label(found.slice(0, 4), [])).toBe("Share all 4");
    expect(label(found.slice(0, 1), [])).toBe("Share the photo");
  });

  it("shares a photo found after the others on its own", () => {
    expect(nextTurn(["new", "a", "b"], new Set(["a", "b"])).ids).toEqual(["new"]);
  });

  it("says when the photos are ready for another tap, and how many it has so far", () => {
    expect(readyLabel("Save or share", 10)).toBe("Ready. Save or share 10");
    expect(readyLabel("Share", 1)).toBe("Ready. Share the photo");
    expect(fetchingLabel(3, 10)).toBe("Getting 3 of 10");
  });
});

describe("the files themselves", () => {
  it("names the smaller copy after the kind of file it is", () => {
    expect(sharedName("lina-and-omar-0a1b2c3d.heic", "image/jpeg")).toBe("lina-and-omar-0a1b2c3d.jpg");
    expect(sharedName("lina-and-omar-0a1b2c3d.png", "image/png")).toBe("lina-and-omar-0a1b2c3d.png");
    expect(sharedName("lina-and-omar-0a1b2c3d.jpg", "application/unknown")).toBe("lina-and-omar-0a1b2c3d.jpg");
  });

  it("says which photos came smaller or not at all, and nothing when every one came whole", () => {
    expect(leftOutText({ smaller: 0, missing: 0 })).toBe("");
    expect(leftOutText({ smaller: 1, missing: 0 })).toBe("1 photo is a smaller copy, because its full size hasn’t arrived yet.");
    expect(leftOutText({ smaller: 0, missing: 2 })).toBe("2 photos were left out, because the event no longer has them.");
    expect(leftOutText({ smaller: 3, missing: 1 })).toBe("3 photos are smaller copies, because their full sizes haven’t arrived yet. 1 photo was left out, because the event no longer has it.");
  });

  it("says why the rest were left out", () => {
    expect(leftOutText({ arriving: 1 })).toBe("1 photo was left out, because the full size hasn’t arrived yet. Try again later to get it.");
    expect(leftOutText({ missing: 1, waiting: 2 })).toBe("1 photo was left out, because the event no longer has it. 2 photos were left out, because the host hasn’t approved them yet.");
  });

  it("counts what came of each photo", () => {
    expect(countLeftOut([{ isSmaller: false }, { isSmaller: true }, "missing", "arriving", "arriving"])).toEqual({ smaller: 1, missing: 1, arriving: 2 });
  });
});

describe("what the server said about a photo", () => {
  it.each([
    [200, "image/jpeg", "photo"],
    [200, "application/octet-stream", "photo"],
    [404, "text/plain", "missing"],
    [409, "text/plain", "arriving"],
    [401, "text/plain", "locked"],
    [200, "text/html; charset=utf-8", "locked"],
    [500, "text/plain", "failed"],
  ] as const)("reads a %i answer of %s as %s", (status, contentType, answer) => {
    expect(photoAnswer({ status, contentType })).toBe(answer);
  });
});
