import { describe, expect, it } from "vitest";
import { cornerColour, drawnArea, fitInside, isSeeThrough, pickedLogoError, PICKED_MAX_BYTES, PICKED_MAX_SIDE, placeOnCard, plateFor, platePadding, WHITE } from "../src/features/brand/client/_logo-plan";
import { jpegBytes, pngBytes, webpBytes } from "./brand-helpers";

type Pixel = [number, number, number, number];
const CLEAR: Pixel = [0, 0, 0, 0];
const BLACK: Pixel = [10, 10, 10, 255];
const PALE: Pixel = [250, 250, 240, 255];

function picture(width: number, pixels: Pixel[]) {
  return { width, height: pixels.length / width, data: new Uint8ClampedArray(pixels.flat()) };
}

describe("a picked logo", () => {
  it("is a PNG, JPEG or WebP, by its own bytes", () => {
    for (const bytes of [pngBytes(300, 80), jpegBytes(300, 80), webpBytes(300, 80)]) expect(pickedLogoError(bytes)).toBeNull();
    expect(pickedLogoError(new TextEncoder().encode("<svg xmlns='x'></svg>".padEnd(64)))).toContain("PNG, JPEG or WebP");
  });

  it("is refused before it is opened when it is too big", () => {
    expect(pickedLogoError(pngBytes(PICKED_MAX_SIDE + 1, 80))).toContain("too big");
    expect(pickedLogoError(new Uint8Array(PICKED_MAX_BYTES + 1))).toContain("10 MB");
    expect(pickedLogoError(pngBytes(0, 80))).toContain("empty");
  });
});

describe("redrawing a logo", () => {
  it("shrinks it into the box, keeps its shape, and never enlarges it", () => {
    expect(fitInside({ width: 2400, height: 480 }, { width: 600, height: 240 })).toEqual({ width: 600, height: 120 });
    expect(fitInside({ width: 100, height: 40 }, { width: 600, height: 240 })).toEqual({ width: 100, height: 40 });
    expect(fitInside({ width: 5000, height: 1 }, { width: 600, height: 240 })).toEqual({ width: 600, height: 1 });
  });

  it("trims the empty edges of a see-through logo", () => {
    const logo = picture(4, [CLEAR, CLEAR, CLEAR, CLEAR, CLEAR, BLACK, BLACK, CLEAR, CLEAR, CLEAR, CLEAR, CLEAR]);
    expect(isSeeThrough(logo)).toBe(true);
    expect(drawnArea(logo)).toEqual({ left: 1, top: 1, width: 2, height: 1 });
    expect(drawnArea(picture(1, [CLEAR]))).toBeNull();
    expect(isSeeThrough(picture(2, [BLACK, PALE]))).toBe(false);
  });

  it("puts a dark logo on white and a pale one on black", () => {
    expect(plateFor(picture(2, [BLACK, CLEAR]))).toBe(WHITE);
    expect(plateFor(picture(2, [PALE, CLEAR]))).toBe("#0f0f0f");
    expect(plateFor(picture(3, [PALE, PALE, BLACK]))).toBe("#0f0f0f");
    expect(platePadding({ width: 300, height: 100 })).toBe(12);
  });

  it("centres it on the link picture, inside the square some chat apps cut out, on its own corner colour", () => {
    expect(placeOnCard({ width: 600, height: 120 })).toEqual({ width: 560, height: 112, left: 320, top: 259 });
    const tall = placeOnCard({ width: 100, height: 200 });
    expect(tall.height).toBeLessThanOrEqual(630);
    expect(cornerColour(picture(1, [[18, 52, 86, 255]]))).toBe("#123456");
  });
});
