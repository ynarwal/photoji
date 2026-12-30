import { describe, expect, it } from "vitest";
import { isIphoneOrIpad } from "../src/client/_device";
import { afterPhotoShareFailed, photoButtons, smallerCopyWords } from "../src/features/event-page/client/_photo-share";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const named = (name: string) => Object.assign(new Error("refused"), { name });

describe("an iPhone or iPad", () => {
  it("is known by its name, or by the touch screen when an iPad says it is a Mac", () => {
    expect(isIphoneOrIpad({ userAgent: IPHONE, touchPoints: 5 })).toBe(true);
    expect(isIphoneOrIpad({ userAgent: MAC, touchPoints: 5 })).toBe(true);
    expect(isIphoneOrIpad({ userAgent: MAC, touchPoints: 0 })).toBe(false);
    expect(isIphoneOrIpad({ userAgent: ANDROID, touchPoints: 5 })).toBe(false);
  });
});

describe("the ways to keep or share one photo", () => {
  it("is one button on an iPhone, where saving to Photos and sharing are the same sheet", () => {
    for (const canCopyPhotos of [true, false]) {
      expect(photoButtons({ isIphone: true, canShareFiles: true, canCopyPhotos })).toEqual({ share: { kind: "sheet", label: "Save or share", name: "Save or share photo" }, hasDownload: false });
    }
  });

  it("is Share and a plain Download anywhere else that can share files", () => {
    expect(photoButtons({ isIphone: false, canShareFiles: true, canCopyPhotos: true })).toEqual({ share: { kind: "sheet", label: "Share", name: "Share photo" }, hasDownload: true });
  });

  it("is Copy photo where files can't be shared but a picture can be copied", () => {
    expect(photoButtons({ isIphone: false, canShareFiles: false, canCopyPhotos: true })).toEqual({ share: { kind: "copy", label: "Copy photo", name: "Copy photo" }, hasDownload: true });
  });

  it("is Download alone where neither works", () => {
    for (const isIphone of [true, false]) expect(photoButtons({ isIphone, canShareFiles: false, canCopyPhotos: false })).toEqual({ share: null, hasDownload: true });
  });
});

describe("when the share sheet doesn't open", () => {
  const onAndroid = { isFreshTap: false, hasDownload: true };

  it("does nothing when the person closed it", () => {
    expect(afterPhotoShareFailed(named("AbortError"), onAndroid)).toBe("nothing");
    expect(afterPhotoShareFailed(named("AbortError"), { isFreshTap: true, hasDownload: false })).toBe("nothing");
  });

  it("asks for another tap when fetching the photo outlived the first one", () => {
    expect(afterPhotoShareFailed(named("NotAllowedError"), onAndroid)).toBe("tap-again");
    expect(afterPhotoShareFailed(named("NotAllowedError"), { isFreshTap: false, hasDownload: false })).toBe("tap-again");
  });

  it("says so when Download is there to use instead", () => {
    expect(afterPhotoShareFailed(new TypeError("Failed to fetch"), onAndroid)).toBe("say-so");
    expect(afterPhotoShareFailed(named("NotAllowedError"), { isFreshTap: true, hasDownload: true })).toBe("say-so");
  });

  it("saves the file itself on an iPhone, which has no Download beside it", () => {
    expect(afterPhotoShareFailed(new TypeError("Failed to fetch"), { isFreshTap: false, hasDownload: false })).toBe("save-file");
    expect(afterPhotoShareFailed(named("NotAllowedError"), { isFreshTap: true, hasDownload: false })).toBe("save-file");
  });
});

it("says why a photo went out as a smaller copy", () => {
  for (const hasDownload of [true, false]) {
    expect(smallerCopyWords("still-arriving", { hasDownload })).toBe("This is a smaller copy, because the full size hasn’t arrived yet.");
  }
  expect(smallerCopyWords("not-shareable", { hasDownload: true })).toBe("This is a smaller copy, because this kind of file can’t be shared. Download keeps the original.");
});

it("doesn't send an iPhone to a Download button it doesn't have", () => {
  const { hasDownload } = photoButtons({ isIphone: true, canShareFiles: true, canCopyPhotos: true });
  expect(smallerCopyWords("not-shareable", { hasDownload })).toBe("This is a smaller copy, because this kind of file can’t be shared.");
});
