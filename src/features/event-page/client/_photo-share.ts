import { afterShareFailed } from "../../../client/_share-selection";

export type ShareButton = { kind: "sheet" | "copy"; label: string; name: string };
export type PhotoButtons = { share: ShareButton | null; hasDownload: boolean };

export function photoButtons({ isIphone, canShareFiles, canCopyPhotos }: { isIphone: boolean; canShareFiles: boolean; canCopyPhotos: boolean }): PhotoButtons {
  // Only the share sheet saves to an iPhone's Photos, so a second button would open the same sheet.
  if (canShareFiles && isIphone) return { share: { kind: "sheet", label: "Save or share", name: "Save or share photo" }, hasDownload: false };
  if (canShareFiles) return { share: { kind: "sheet", label: "Share", name: "Share photo" }, hasDownload: true };
  if (canCopyPhotos) return { share: { kind: "copy", label: "Copy photo", name: "Copy photo" }, hasDownload: true };
  return { share: null, hasDownload: true };
}

export type AfterFailure = "nothing" | "tap-again" | "save-file" | "say-so";

export function afterPhotoShareFailed(error: unknown, { isFreshTap, hasDownload }: { isFreshTap: boolean; hasDownload: boolean }): AfterFailure {
  const failure = afterShareFailed(error);
  if (failure === "closed-by-guest") return "nothing";
  if (failure === "needs-new-tap" && !isFreshTap) return "tap-again";
  return hasDownload ? "say-so" : "save-file";
}

export type SmallerReason = "still-arriving" | "not-shareable";

export function smallerCopyWords(reason: SmallerReason, { hasDownload }: { hasDownload: boolean }): string {
  if (reason === "still-arriving") return "This is a smaller copy, because the full size hasn’t arrived yet.";
  const words = "This is a smaller copy, because this kind of file can’t be shared.";
  return hasDownload ? `${words} Download keeps the original.` : words;
}
