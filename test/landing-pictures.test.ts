import { describe, expect, it } from "vitest";
import { SAMPLE_KINDS } from "../src/features/demo";
import { lensOver, nudged, placeOf, pointAt, type Point } from "../src/features/demo/client/_magnifier";
import { landingPage } from "../src/pages/landing";
import { landingSample } from "../src/pages/landing-demo";

function section(name: string, kind: (typeof SAMPLE_KINDS)[number] = "wedding"): string {
  const page = landingPage(false, undefined, kind);
  const start = page.indexOf(`<section class="${name} demo"`);
  return page.slice(start, page.indexOf("</section>", start));
}

const PHOTO = { width: 800, height: 600 };
const LENS = { lens: 168, zoom: 5 };

describe("the magnifying glass", () => {
  it("opens over the detail, whatever the shape of the frame", () => {
    const eye: Point = [0.39, 0.44];
    for (const frame of [{ width: 800, height: 600 }, { width: 300, height: 400 }, { width: 700, height: 200 }]) {
      const at = placeOf(eye, frame, PHOTO);
      const { width, height, photoLeft, photoTop } = lensOver(at, { frame, photo: PHOTO, focus: eye, ...LENS });
      expect((LENS.lens / 2 - photoLeft) / width).toBeCloseTo(eye[0]);
      expect((LENS.lens / 2 - photoTop) / height).toBeCloseTo(eye[1]);
    }
  });

  it("keeps every kind's detail inside a square frame, a tall one and a wide one", () => {
    for (const kind of SAMPLE_KINDS) {
      const { at } = landingSample(kind).closeUp;
      for (const frame of [{ width: 300, height: 300 }, { width: 420, height: 470 }, { width: 800, height: 400 }]) {
        for (const share of placeOf(at, frame, PHOTO)) {
          expect(share, kind).toBeGreaterThan(0.05);
          expect(share, kind).toBeLessThan(0.95);
        }
      }
    }
  });

  it("shows the photo five times bigger, centred on the pointer", () => {
    const frame = { width: 400, height: 300 };
    expect(lensOver([0.5, 0.5], { frame, photo: PHOTO, focus: [0.5, 0.5], ...LENS })).toEqual({ left: 116, top: 66, width: 2000, height: 1500, photoLeft: 84 - 1000, photoTop: 84 - 750 });
  });

  it("follows the pointer and the arrow keys, and stays over the photo", () => {
    expect(pointAt(100, 75, { width: 400, height: 300 })).toEqual([0.25, 0.25]);
    expect(pointAt(-5, 900, { width: 400, height: 300 })).toEqual([0, 1]);
    expect(nudged([0.5, 0.5], "ArrowRight")).toEqual([0.53, 0.5]);
    expect(nudged([0.5, 0.5], "ArrowUp")).toEqual([0.5, 0.46]);
    expect(nudged([0, 1], "ArrowLeft")).toEqual([0, 1]);
    expect(nudged([0, 1], "ArrowDown")).toEqual([0, 1]);
    expect(nudged([0.5, 0.5], "Tab")).toBeNull();
  });

  it("describes the photo and hides the glass until scripts run", () => {
    for (const kind of SAMPLE_KINDS) {
      const html = section("originals", kind);
      expect(html, kind).toContain(`alt="${landingSample(kind).closeUp.alt.replace(/'/g, "&#39;")}"`);
      expect(html, kind).toContain('<span class="lens" data-needs-script hidden>');
      expect(html, kind).not.toContain("tabindex");
    }
  });
});
