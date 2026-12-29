import { describe, expect, it } from "vitest";
import { areTurnsFirst, pickedDownload, saveWays, turnsHint } from "../src/features/event-page/client/_save-ways";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const iphone = { isSample: false, userAgent: IPHONE, touchPoints: 5, isTouchFirst: true, canShareFiles: true, canWriteFolder: false };
const iphoneWithoutSharing = { ...iphone, canShareFiles: false };
const ipad = { ...iphone, userAgent: MAC };
const chromeComputer = { isSample: false, userAgent: MAC, touchPoints: 0, isTouchFirst: false, canShareFiles: true, canWriteFolder: true };
const chromeAndroid = { isSample: false, userAgent: ANDROID, touchPoints: 5, isTouchFirst: true, canShareFiles: true, canWriteFolder: true };
const olderChromeAndroid = { ...chromeAndroid, canWriteFolder: false };
const firefoxAndroid = { ...olderChromeAndroid, canShareFiles: false };
const macSafari = { ...chromeComputer, canWriteFolder: false };
const firefoxComputer = { ...macSafari, canShareFiles: false };

describe("which way of saving comes first", () => {
  it("is a folder wherever the browser can write to one", () => {
    expect(saveWays(chromeComputer)).toEqual({ main: "folder", hasTurns: false });
    expect(saveWays(chromeAndroid)).toEqual({ main: "folder", hasTurns: false });
  });

  it("is the share sheet on an iPhone or iPad, the only way into Photos", () => {
    expect(saveWays(iphone)).toEqual({ main: "turns", hasTurns: true });
    expect(saveWays(ipad)).toEqual({ main: "turns", hasTurns: true });
  });

  it("is the zip on other phones, with the share sheet beside it", () => {
    expect(saveWays(olderChromeAndroid)).toEqual({ main: "zip", hasTurns: true });
  });

  it("is the zip alone on a computer that can't write to a folder, even one with a share sheet, and on a phone with neither", () => {
    expect(saveWays(firefoxAndroid)).toEqual({ main: "zip", hasTurns: false });
    expect(saveWays(macSafari)).toEqual({ main: "zip", hasTurns: false });
    expect(saveWays(firefoxComputer)).toEqual({ main: "zip", hasTurns: false });
    expect(saveWays(iphoneWithoutSharing)).toEqual({ main: "zip", hasTurns: false });
  });
});

describe("Download after picking photos", () => {
  it("saves one photo as itself, except on an iPhone, where only the share sheet reaches Photos", () => {
    for (const device of [chromeComputer, chromeAndroid, olderChromeAndroid, macSafari, firefoxComputer]) expect(pickedDownload(device, 1)).toBe("photo");
    expect(pickedDownload(iphone, 1)).toBe("sheet");
    expect(pickedDownload(iphoneWithoutSharing, 1)).toBe("zip");
  });

  it("asks how to save several where there is a better way than a zip, and starts the zip where there isn't", () => {
    for (const device of [chromeComputer, chromeAndroid, iphone, olderChromeAndroid]) expect(pickedDownload(device, 2)).toBe("sheet");
    for (const device of [macSafari, firefoxComputer, iphoneWithoutSharing]) expect(pickedDownload(device, 2)).toBe("zip");
  });
});

it("keeps to the zip in the sample event", () => {
  for (const device of [chromeComputer, iphone, olderChromeAndroid]) {
    expect(saveWays({ ...device, isSample: true })).toEqual({ main: "zip", hasTurns: false });
    expect(pickedDownload({ ...device, isSample: true }, 1)).toBe("zip");
    expect(pickedDownload({ ...device, isSample: true }, 3)).toBe("zip");
  }
});

describe("which button of an iPhone's sheet comes first", () => {
  it("is the share sheet up to ten turns, and the zip after that", () => {
    for (const device of [iphone, ipad]) {
      expect([1, 100, 101, 5000].map((count) => areTurnsFirst(device, count))).toEqual([true, true, false, false]);
      expect(turnsHint(device, 100)).toMatch(/^In the sheet that opens, .* All 100 take 10 turns/);
      expect(turnsHint(device, 101)).toMatch(/^A zip has all 101 in one go, .* takes 11 turns/);
    }
  });

  it("is never the share sheet on other phones", () => {
    expect(areTurnsFirst(olderChromeAndroid, 5)).toBe(false);
  });
});

describe("what an iPhone is told about saving in turns", () => {
  it("says how many turns it takes, and what the zip does instead", () => {
    expect(turnsHint(iphone, 7)).toBe("In the sheet that opens, choose Save Images to put them in Photos.");
    expect(turnsHint(iphone, 48)).toBe("In the sheet that opens, choose Save Images to put them in Photos. All 48 take 5 turns, 10 at a time. A zip has them all in one go, in the Files app.");
  });

  it("points to the zip when there are too many turns to sit through", () => {
    expect(turnsHint(iphone, 5000)).toBe("A zip has all 5,000 in one go, in the Files app. Saving them to Photos takes 500 turns, 10 at a time. Choose Save Images in the sheet that opens.");
  });

  it("only counts the turns on other phones", () => {
    expect(turnsHint(olderChromeAndroid, 7)).toBe("");
    expect(turnsHint(olderChromeAndroid, 48)).toBe("Sharing all 48 takes 5 turns, 10 at a time.");
  });
});
