import { describe, expect, it } from "vitest";
import CI from "../.github/workflows/ci.yml?raw";
import PLAYWRIGHT_CONFIG from "../playwright.config.ts?raw";
import { WORKERS, dealSpecs, finishSeconds, parsePart, secondsOf, specsIn } from "../scripts/e2e-part";

const SPECS = Object.keys(import.meta.glob("../e2e/**/*.spec.ts", { query: "?raw" })).map((path) => path.replace("../", ""));
const PARTS = dealSpecs(13, SPECS);

describe("splitting the end-to-end specs between the runners", () => {
  it("runs every spec on exactly one runner", () => {
    expect(SPECS.length).toBeGreaterThan(200);
    expect(PARTS.flat().sort()).toEqual([...SPECS].sort());
    expect(specsIn({ number: 3, of: 13 }, SPECS)).toEqual(PARTS[2]);
  });

  it("gives the runners as many specs as each other, to within one", () => {
    const sizes = PARTS.map((part) => part.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
  });

  it("spreads the slow specs that sit together in the alphabet", () => {
    const iphoneSpecs = PARTS.map((part) => part.filter((spec) => spec.startsWith("e2e/phone-iphone")).length);
    const evenShare = Math.ceil(iphoneSpecs.reduce((sum, count) => sum + count, 0) / PARTS.length);
    expect(Math.max(...iphoneSpecs)).toBeLessThanOrEqual(evenShare);
  });

  it("gives every runner about the same amount of work", () => {
    const seconds = PARTS.map((part) => secondsOf(part));
    const average = seconds.reduce((sum, part) => sum + part, 0) / seconds.length;
    expect(Math.max(...seconds)).toBeLessThan(average * 1.1);
  });

  it("leaves no runner with a slow spec still going after its other worker has finished", () => {
    const evenFinish = secondsOf(PARTS.flat()) / PARTS.length / WORKERS;
    const lastFinish = Math.max(...PARTS.map((part) => finishSeconds(part)));
    expect(lastFinish).toBeLessThan(evenFinish * 1.1);
  });

  it("works out when a runner finishes from its two workers taking the specs in alphabetical order", () => {
    expect(PLAYWRIGHT_CONFIG).toContain(`const WORKERS = ${WORKERS};`);
    expect(finishSeconds(["z", "b", "a"], { a: 10, b: 10, z: 50 })).toBe(60);
    expect(finishSeconds(["c", "b", "a"], { a: 50, b: 10, c: 10 })).toBe(50);
  });

  it("keeps slow neighbours apart and puts the slowest with the least other work", () => {
    const known = { a: 90, b: 80, c: 10, d: 1 };
    expect(dealSpecs(2, ["a", "b", "c", "d"], known)).toEqual([["a", "d"], ["b", "c"]]);
  });

  it("counts a spec it has no time for as a typical one", () => {
    expect(secondsOf(["new"], { a: 1, b: 5, c: 60 })).toBe(5);
  });

  it("reads which part to run, and stops on anything else", () => {
    expect(parsePart("--shard=3/10")).toEqual({ number: 3, of: 10 });
    for (const arg of [undefined, "3/10", "--shard=0/10", "--shard=11/10", "--shard=/10"]) expect(() => parsePart(arg)).toThrow("--shard=<part>/<parts>");
  });

  it("is what CI runs", () => {
    expect(CI).toContain('"$IMAGE" node scripts/e2e-part.ts --shard=${{ matrix.shard }}/13 --retries=1');
  });
});
