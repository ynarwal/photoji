import { describe, expect, it } from "vitest";
import { SHARED_CSS } from "../src/pages/styles";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const FONT_FILES = ["../src/fonts.ts", "../src/index.ts"];
const OLD_LOOK = /geist|GEIST|Geist|WRAPPER_FONT|font-wrapper|wrapper-800|"Wrapper"|--safelight|--font-counter|Alumni|ALUMNI|--font-display|--(on-)?gold|--flash-yellow/;

describe("the look before the light table", () => {
  it("is gone from every source file but the two that serve its font files", () => {
    const pages = Object.entries(SOURCE_FILES).filter(([path]) => !FONT_FILES.includes(path) && !path.endsWith("generated.ts"));
    expect(pages.length).toBeGreaterThan(100);
    expect(pages.filter(([, source]) => OLD_LOOK.test(source)).map(([path]) => path)).toEqual([]);
  });

  it("declares only the three fonts the pages use, and the stand-in for headlines", () => {
    const families = [...SHARED_CSS.matchAll(/@font-face \{ font-family: "([^"]+)"/g)].map(([, family]) => family);
    expect(families.sort()).toEqual(["Albert Sans", "Bricolage Fallback", "Bricolage Grotesque", "JetBrains Mono"]);
    expect(SOURCE_FILES["../src/fonts.ts"]).not.toMatch(/font-family: "(Wrapper|Geist|Geist Mono|Alumni Sans)"/);
  });
});
