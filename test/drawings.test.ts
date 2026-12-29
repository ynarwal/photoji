import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { FRAMES, HERS, contactSheetSvg } from "../src/drawn/contact-sheet";
import { crowdSvg } from "../src/drawn/crowd";
import { drawingUrl } from "../src/drawn/files";
import { selfieSvg } from "../src/drawn/selfie";

const DRAWINGS = { crowd: crowdSvg, sheet: contactSheetSvg, selfie: selfieSvg };
const NAMES = ["crowd", "sheet", "selfie"] as const;
const MOST_COMPRESSED_BYTES = 20_000;

const get = (path: string) => exports.default.fetch(`https://example.com${path}`);

async function compressedBytes(text: string): Promise<number> {
  return (await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer()).byteLength;
}

describe("the drawings on our own pages", () => {
  it.each(NAMES)("serves the %s under a name that changes with it, to keep for good", async (name) => {
    const url = drawingUrl(name);
    expect(url).toMatch(new RegExp(`^/assets/${name}\\.[0-9a-f]{8}\\.svg$`));
    const response = await get(url);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/svg+xml");
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(response.headers.get("content-security-policy")).toBe("default-src 'none'");
    expect(await response.text()).toBe(DRAWINGS[name]());
    expect((await get(url.replace(/\.[0-9a-f]{8}\./, ".00000000."))).status).toBe(404);
  });

  it.each(NAMES)("draws the %s the same every time, in greys only, with nothing broken or loaded from elsewhere", (name) => {
    const svg = DRAWINGS[name]();
    expect(DRAWINGS[name]()).toBe(svg);
    expect(svg).not.toMatch(/NaN|undefined|Infinity|<script|<image/);
    expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/https?:/);
    for (const [colour] of svg.matchAll(/#[0-9a-f]{6}\b/g)) expect(colour).toMatch(/^#([0-9a-f]{2})\1\1$/);
    for (const [, id] of svg.matchAll(/(?:url\(|href=")#(\w+)/g)) expect(svg, id).toContain(`id="${id}"`);
  });

  it("stay small enough to load on a slow phone", async () => {
    for (const name of NAMES) expect(await compressedBytes(DRAWINGS[name]()), name).toBeLessThan(MOST_COMPRESSED_BYTES);
  });

  it("put her in the nine frames of the contact sheet that are circled, and in no other", () => {
    const frames = contactSheetSvg().split("<svg x=").slice(1);
    expect(frames).toHaveLength(FRAMES);
    expect(frames.flatMap((frame, i) => (frame.includes('href="#her"') ? [i] : []))).toEqual(HERS);
  });
});
