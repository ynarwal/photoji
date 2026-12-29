import { describe, expect, it } from "vitest";
import { fitsOnPhone, keepWays } from "../src/features/faces/client/_keep-found";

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
});
