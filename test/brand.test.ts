import { describe, expect, it } from "vitest";
import { brandColours, BUSINESS_NAME_MAX, colourNote, OUR_COLOURS, parseBrandJson, parseBusinessName, parseColour, parseLogoFiles, parseWebsite } from "../src/core/brand";
import { contrastRatio } from "../src/core/theme";

const HARD_COLOURS = ["#ffffff", "#000000", "#ffff00", "#00ff00", "#0000ff", "#ff0000", "#808080", "#777777", "#0b0b3b", "#f7d9e3", "#12e5e5", "#7a7a10", "#fefe00", "#010120"];
const ID = "0123456789abcdef".repeat(2);

describe("one picked colour", () => {
  it("always leaves text and buttons at 4.5:1 or more, on light and dark pages", () => {
    const steps = ["00", "33", "66", "99", "cc", "ff"];
    const cube = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)));
    for (const colour of [...HARD_COLOURS, ...cube]) {
      const colours = brandColours(colour);
      for (const mode of ["light", "dark"] as const) {
        const { background, brand, onBrand } = colours[mode];
        expect(contrastRatio(brand, background), `${colour} on a ${mode} page`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(onBrand, brand), `text on ${colour} in ${mode}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("stays exactly as picked where it already reads well", () => {
    expect(brandColours("#0b6e4f").light.brand).toBe("#0b6e4f");
    expect(brandColours("#ffcc00").dark.brand).toBe("#ffcc00");
  });

  it("changes nothing but the accent, and nothing at all when none is picked", () => {
    const { light } = brandColours("#0b6e4f");
    expect({ ...light, brand: OUR_COLOURS.light.brand, onBrand: OUR_COLOURS.light.onBrand }).toEqual(OUR_COLOURS.light);
    expect(brandColours(null)).toEqual(OUR_COLOURS);
  });

  it("tells the photographer which guests see another shade", () => {
    expect(colourNote("#ffcc00")).toBe("On light screens guests see a darker shade of it, so it stays easy to read.");
    expect(colourNote("#0b3d2e")).toBe("On dark screens guests see a lighter shade of it, so it stays easy to read.");
    expect(colourNote("#7a7a7a")).toContain("darker shade on light screens and a lighter one on dark screens");
    expect(colourNote(null)).toBe("");
  });

  it("is a plain six-digit colour, and our own ink means no colour", () => {
    expect(parseColour("#1F4FD8")).toEqual({ ok: true, value: "#1f4fd8" });
    expect(parseColour("")).toEqual({ ok: true, value: null });
    expect(parseColour("#1b1b1b")).toEqual({ ok: true, value: null });
    for (const bad of ["red", "#fff", "#1f4fd8;}", "url(https:evil)", "#1f4fd8 }</style><script>", "var(--x)"]) expect(parseColour(bad).ok, bad).toBe(false);
  });
});

describe("a business name", () => {
  it("is one line without hidden characters, and not too long", () => {
    expect(parseBusinessName("  Vera\n Lind\u202e  Photography ")).toEqual({ ok: true, value: "Vera Lind Photography" });
    expect(parseBusinessName(" ").ok).toBe(false);
    expect(parseBusinessName("x".repeat(BUSINESS_NAME_MAX)).ok).toBe(true);
    expect(parseBusinessName("x".repeat(BUSINESS_NAME_MAX + 1)).ok).toBe(false);
  });
});

describe("a website", () => {
  it("is https, with https added for the photographer", () => {
    expect(parseWebsite("www.lenapark.com")).toEqual({ ok: true, value: { href: "https://www.lenapark.com/", host: "lenapark.com" } });
    expect(parseWebsite("https://lenapark.com/work?x=1")).toEqual({ ok: true, value: { href: "https://lenapark.com/work?x=1", host: "lenapark.com" } });
    expect(parseWebsite("")).toEqual({ ok: true, value: null });
  });

  it("refuses every other kind of address", () => {
    const bad = ["http://lenapark.com", "javascript:alert(1)", "data:text/html,x", "ftp://lenapark.com", "https://me:pass@lenapark.com", "https://lenapark.com:8443", "https://localhost", "https://127.0.0.1", "https://[::1]", "lena park", "//", `lenapark.com/${"x".repeat(300)}`];
    for (const address of bad) expect(parseWebsite(address).ok, address).toBe(false);
  });
});

describe("a saved brand", () => {
  const saved = { name: "Vera Lind", colour: "#0b6e4f", website: "https://veralind.com/", logo: `${ID}-300x80.png`, card: `${ID}-card.jpg` };

  it("reads back with the logo's size from its file name", () => {
    expect(parseBrandJson(JSON.stringify(saved))).toEqual({
      name: "Vera Lind",
      colour: "#0b6e4f",
      website: { href: "https://veralind.com/", host: "veralind.com" },
      logo: { file: saved.logo, card: saved.card, width: 300, height: 80 },
    });
  });

  it("is ignored whole when any part is not what we would have saved", () => {
    expect(parseBrandJson(null)).toBeNull();
    expect(parseBrandJson("{")).toBeNull();
    expect(parseBrandJson(JSON.stringify({ ...saved, colour: "red" }))).toBeNull();
    expect(parseBrandJson(JSON.stringify({ ...saved, website: "javascript:alert(1)" }))).toBeNull();
  });

  it("never names a file outside our own pattern", () => {
    for (const file of ["../events/1/x/original", `${ID}-300x80.svg`, `${ID}-0x80.png`, `${ID}-300x80.png/../x`, "logo.png"]) expect(parseLogoFiles(file, saved.card), file).toBeNull();
    expect(parseLogoFiles(saved.logo, "card.jpg")).toBeNull();
  });
});
