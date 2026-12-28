import { describe, expect, it } from "vitest";

const FEATURE_FILES = import.meta.glob<string>("../src/features/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });

describe("feature type in Studio", () => {
  it("uses the Wrapper font nowhere in src/features", () => {
    expect(Object.keys(FEATURE_FILES).length).toBeGreaterThan(0);
    for (const [path, source] of Object.entries(FEATURE_FILES)) {
      expect(source, path).not.toContain("--font-wrapper");
    }
  });
});
