import { describe, expect, it } from "vitest";
import { cantReachWords, goneWords, keysLeft, leftWords, photosToCarryOn, withoutUploaded } from "../src/features/event-page/client/_folder-job";
import { fileKey } from "../src/features/event-page/client/_picked-files";

const file = (name: string, lastModified = 1) => ({ name, size: 10, lastModified });
const [a, b, c] = [file("a.jpg"), file("b.jpg"), file("c.jpg")];
const sentAs = (...files: [ReturnType<typeof file>, string][]) => new Map(files.map(([one, id]) => [fileKey(one), id]));

describe("a folder that carries on after the page is closed", () => {
  it("has left what this browser hasn't sent", () => {
    const keys = [a, b, c].map(fileKey);
    expect(keysLeft({ keys }, sentAs([b, "photo-b"]))).toEqual([fileKey(a), fileKey(c)]);
  });

  it("counts a photo taken out of the queue as done", () => {
    expect(keysLeft({ keys: [fileKey(a)] }, sentAs([a, ""]))).toEqual([]);
  });

  it("sends only photos that were there when it was added", () => {
    const { photos, gone } = photosToCarryOn([a, b].map(fileKey), [a, b, file("private.jpg")]);
    expect(photos).toEqual([a, b]);
    expect(gone.size).toBe(0);
  });

  it("says which photos moved or changed since", () => {
    const { photos, gone } = photosToCarryOn([a, b].map(fileKey), [a, file("b.jpg", 2)]);
    expect(photos).toEqual([a]);
    expect([...gone]).toEqual([fileKey(b)]);
  });

  it("sends a photo once when the folder holds the same file twice", () => {
    expect(photosToCarryOn([fileKey(a)], [a, { ...a }]).photos).toEqual([a]);
  });
});

describe("adding a folder again", () => {
  const listed = (id: string, album = "") => ({ id, album });

  it("leaves out photos that are still in the event", () => {
    const sent = sentAs([a, "photo-a"], [b, "photo-b"]);
    expect(withoutUploaded([a, b, c], { sent, inEvent: [listed("photo-a"), listed("photo-b")], album: "" })).toEqual([c]);
  });

  it("sends a photo again when it was deleted from the event, or taken out of the queue", () => {
    const sent = sentAs([a, "photo-a"], [b, ""]);
    expect(withoutUploaded([a, b], { sent, inEvent: [listed("another")], album: "" })).toEqual([a, b]);
  });

  it("sends an unfiled photo again when an album is chosen, so it gets filed there", () => {
    const sent = sentAs([a, "photo-a"], [b, "photo-b"]);
    expect(withoutUploaded([a, b], { sent, inEvent: [listed("photo-a"), listed("photo-b", "7")], album: "9" })).toEqual([a]);
  });
});

describe("what the page says about a folder", () => {
  it("counts what is left", () => {
    expect(leftWords({ name: "Wedding", left: 1243 })).toBe("1,243 photos from “Wedding” aren’t uploaded yet.");
    expect(leftWords({ name: "Wedding", left: 1 })).toBe("1 photo from “Wedding” isn’t uploaded yet.");
  });

  it("says what to do about photos it can't find", () => {
    expect(goneWords({ name: "Wedding", gone: 3 })).toBe("3 photos in “Wedding” moved or changed. Add the folder again to upload them.");
    expect(goneWords({ name: "Wedding", gone: 1 })).toBe("1 photo in “Wedding” moved or changed. Add the folder again to upload it.");
    expect(cantReachWords("Wedding")).toBe("Couldn’t open “Wedding”. If it’s on a drive or card, connect it, then press Continue.");
  });
});
