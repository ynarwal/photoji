import { describe, expect, it } from "vitest";
import { PHOTO_REVIEW_CSS } from "../src/features/photo-review/views";

const FEATURE_FILES = import.meta.glob<string>("../src/features/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });

function ruleFor(css: string, selector: string): string {
  const rule = css.split("\n").find((line) => line.startsWith(`${selector} {`));
  expect(rule, selector).toBeDefined();
  return rule ?? "";
}

describe("feature type in Studio", () => {
  it("uses the Wrapper font nowhere in src/features", () => {
    expect(Object.keys(FEATURE_FILES).length).toBeGreaterThan(0);
    for (const [path, source] of Object.entries(FEATURE_FILES)) {
      expect(source, path).not.toContain("--font-wrapper");
    }
  });

  it("draws the held stamp as a badge, not in uppercase", () => {
    expect(ruleFor(PHOTO_REVIEW_CSS, ".held-photo .held-stamp")).toContain("height: 22px; padding: 0 7px; border-radius: var(--radius-button); background: var(--surface-2); color: var(--muted); font: 500 12px/1 var(--mono);");
    expect(ruleFor(PHOTO_REVIEW_CSS, ".held-photo .held-stamp")).not.toContain("uppercase");
  });
});
