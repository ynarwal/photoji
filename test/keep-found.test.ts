import { describe, expect, it } from "vitest";
import { fetchingLabel, fitsOnPhone, keepWays, leftOutText, nextTurn, readyLabel, sharedName, shareTurnLabel } from "../src/features/faces/client/_keep-found";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const device = { userAgent: ANDROID, touchPoints: 5, canShareFiles: true, isHomeScreenApp: false };

describe("which way of keeping the photos comes first", () => {
  it("is the share sheet on an iPhone or iPad, with the full-size files, as only that saves to Photos", () => {
    for (const userAgent of [IPHONE, MAC]) {
      expect(keepWays({ ...device, userAgent })).toMatchObject({ main: "share", hasShare: true, hasZip: true, sharedCopy: "original", hint: expect.stringContaining("Save Images") });
    }
  });

  it("is a zip on Android and a computer, with the share sheet beside it where there is one", () => {
    expect(keepWays(device)).toMatchObject({ main: "zip", hasShare: true, hasZip: true, sharedCopy: "display" });
    expect(keepWays({ ...device, userAgent: MAC, touchPoints: 0, canShareFiles: false })).toEqual({ main: "zip", hasShare: false, hasZip: true, sharedCopy: "display", hint: "" });
  });

  it("is a zip on an iPhone that can't share files", () => {
    expect(keepWays({ ...device, userAgent: IPHONE, canShareFiles: false })).toMatchObject({ main: "zip", hasShare: false });
  });

  it("leaves the zip out of an iPhone's Home Screen app", () => {
    expect(keepWays({ ...device, userAgent: IPHONE, isHomeScreenApp: true })).toMatchObject({ main: "share", hasZip: false });
    expect(keepWays({ ...device, isHomeScreenApp: true }).hasZip).toBe(true);
  });
});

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
  it("makes the zip on the phone up to about 300 MB", () => {
    const tenMegabytes = 10 * 1024 * 1024;
    expect(fitsOnPhone(30, tenMegabytes)).toBe(true);
    expect(fitsOnPhone(31, tenMegabytes)).toBe(false);
  });

  it("guesses a usual size when the first photo doesn't give one", () => {
    expect(fitsOnPhone(20, 0)).toBe(true);
    expect(fitsOnPhone(200, 0)).toBe(false);
  });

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
});
