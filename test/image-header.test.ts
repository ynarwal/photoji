import { describe, expect, it } from "vitest";
import { readImageHeader } from "../src/core/image-header";
import { jpegBytes, pngBytes, webpBytes } from "./brand-helpers";

function webp(kind: string, fill: (view: DataView, bytes: Uint8Array) => void): Uint8Array {
  const bytes = new Uint8Array(40);
  bytes.set(new TextEncoder().encode(`RIFF    WEBP${kind}`));
  fill(new DataView(bytes.buffer), bytes);
  return bytes;
}

describe("an image's kind and size, from its own bytes", () => {
  it("reads PNG, JPEG and the three kinds of WebP", () => {
    expect(readImageHeader(pngBytes(300, 80))).toEqual({ type: "png", width: 300, height: 80 });
    expect(readImageHeader(jpegBytes(1200, 630))).toEqual({ type: "jpeg", width: 1200, height: 630 });
    expect(readImageHeader(webpBytes(500, 90))).toEqual({ type: "webp", width: 500, height: 90 });
    const lossy = webp("VP8 ", (view) => {
      view.setUint16(26, 640, true);
      view.setUint16(28, 200, true);
    });
    expect(readImageHeader(lossy)).toEqual({ type: "webp", width: 640, height: 200 });
    const lossless = webp("VP8L", (view) => view.setUint32(21, (99 << 14) | 399, true));
    expect(readImageHeader(lossless)).toEqual({ type: "webp", width: 400, height: 100 });
  });

  it("knows nothing else, whatever it claims to be", () => {
    const text = (words: string) => new TextEncoder().encode(words.padEnd(64));
    for (const words of ["<svg xmlns='x'><script/></svg>", "<!DOCTYPE html><script>", "GIF89a", "%PDF-1.7", ""]) expect(readImageHeader(text(words)), words).toBeNull();
    expect(readImageHeader(new Uint8Array())).toBeNull();
    expect(readImageHeader(pngBytes(1, 1).slice(0, 12))).toBeNull();
    expect(readImageHeader(webp("ALPH", () => {}))).toBeNull();
  });
});
