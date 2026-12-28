import { describe, expect, it } from "vitest";
import { folderNote, photosInFolder, readWholeFolder } from "../src/features/event-page/client/_folder-photos";

const file = (name: string, type = "image/jpeg") => ({ name, type });
const names = (files: { name: string }[]) => files.map(({ name }) => name);

describe("the photos in a folder", () => {
  it("are the files the event takes, and the rest are counted as skipped", () => {
    const { photos, skipped } = photosInFolder([
      file("IMG_1.jpg"),
      file("IMG_1.CR3", ""),
      file("IMG_2.cr2", "image/x-canon-cr2"),
      file("scan.tif", "image/tiff"),
      file("IMG_3.HEIC", ""),
      file("clip.mp4", "video/mp4"),
      file("IMG_1.xmp", ""),
      file("logo.png", "image/png"),
    ]);
    expect(names(photos)).toEqual(["IMG_1.jpg", "IMG_3.HEIC", "logo.png"]);
    expect(skipped).toBe(5);
  });

  it("leaves out hidden files without counting them, even ones named like photos", () => {
    const { photos, skipped } = photosInFolder([file("._IMG_1.jpg"), file(".DS_Store", ""), file("IMG_1.jpg")]);
    expect(names(photos)).toEqual(["IMG_1.jpg"]);
    expect(skipped).toBe(0);
  });
});

describe("what the page says about a folder", () => {
  const photos = (count: number) => Array.from({ length: count }, (_, i) => file(`${i}.jpg`));

  it("says how many files it skipped, and nothing when it took them all", () => {
    expect(folderNote({ photos: photos(1200), skipped: 34 })).toBe("Adding 1,200 photos. 34 other files were skipped, such as RAW files and videos.");
    expect(folderNote({ photos: photos(1), skipped: 1 })).toBe("Adding 1 photo. 1 other file was skipped, such as RAW files and videos.");
    expect(folderNote({ photos: photos(3), skipped: 0 })).toBeNull();
  });

  it("says when there is nothing to add", () => {
    expect(folderNote({ photos: [], skipped: 40 })).toBe("No photos to add in there. Export RAW files as JPEG first.");
  });
});

it("reads a folder until the browser has no more to list", async () => {
  const lists = [["a", "b"], ["c"], []];
  expect(await readWholeFolder(async () => lists.shift() ?? [])).toEqual(["a", "b", "c"]);
});
