import { expect, it } from "vitest";
import { newFiles } from "../src/features/event-page/client/_picked-files";

const file = (name: string, size = 1, lastModified = 1) => ({ name, size, lastModified });

it("leaves out files that are already waiting, and ones picked twice", () => {
  const picked = [file("a"), file("b"), file("b"), file("b", 2), file("b", 1, 2)];
  expect(newFiles(picked, [file("a")])).toEqual([file("b"), file("b", 2), file("b", 1, 2)]);
});

it("sorts out a folder of 5,000 photos picked again without reading each one against all the others", () => {
  let reads = 0;
  const counted = (name: string) => ({
    get name() {
      reads++;
      return name;
    },
    size: 1,
    lastModified: 1,
  });
  const folder = Array.from({ length: 5000 }, (_, i) => counted(`IMG_${i}.jpg`));
  expect(newFiles(folder, folder.slice(0, 4999))).toHaveLength(1);
  expect(reads).toBeLessThan(20_000);
});
