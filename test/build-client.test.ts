import { describe, expect, it } from "vitest";
import { pageScripts } from "../scripts/build-client";
import { CLIENT_SCRIPTS } from "../src/core/client-scripts.generated";

describe("page scripts", () => {
  it("are the top-level files of src/client/ and of each feature's client/, without the _ modules", () => {
    const paths = [
      "src/client/_flight.ts",
      "src/client/guest.ts",
      "src/features/slideshow/client/_turn.ts",
      "src/features/slideshow/client/slideshow.ts",
    ];
    expect(pageScripts(paths)).toEqual({ guest: "src/client/guest.ts", slideshow: "src/features/slideshow/client/slideshow.ts" });
  });

  it("fail the build when two share a name, naming both files", () => {
    const paths = ["src/client/print.ts", "src/features/print-kit/client/print.ts"];
    expect(() => pageScripts(paths)).toThrow('Two page scripts are named "print": src/client/print.ts and src/features/print-kit/client/print.ts');
  });

  it("include the slideshow's, built from its feature folder", () => {
    expect(Object.keys(CLIENT_SCRIPTS)).toContain("slideshow");
  });
});
