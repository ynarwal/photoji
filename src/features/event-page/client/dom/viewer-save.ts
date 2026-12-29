import { isIphoneOrIpad } from "../../../../client/_device";
import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { canShareFiles } from "../../../../client/dom/can-share-files";
import { fetchOriginal } from "../../../../client/dom/fetch-original";
import { byId, find } from "../../../../client/dom/find";
import type { Toasts } from "../../../../client/_toast";
import { afterPhotoShareFailed, photoButtons, smallerCopyWords, type SmallerReason } from "../_photo-share";
import { canCopyPhotos, copyPhoto } from "./copy-photo";

type SaveHost = {
  host: Pick<Toasts, "showToast" | "showError" | "hideToast">;
  photoUrl(id: string): string;
  displayUrl(id: string): string;
  originalUrl(id: string): string;
  current(): HTMLElement | undefined;
};
type ReadyPhoto = { id: string; file: File; smaller: SmallerReason | null };

const COPY_PHOTO_ICON = "M10 9h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM8 18l4-4 3 3 2-2 3 3M4 15V6a2 2 0 0 1 2-2h9";
const STILL_ARRIVING = 409;
const TAP_TO_SHARE = "The photo is ready. Tap again to share it.";
const TAP_TO_SAVE_OR_SHARE = "The photo is ready. Tap again to save or share it.";
const CANT_SHARE = "Couldn’t share the photo. Check your signal and try again, or download it.";
const CANT_COPY = "Couldn’t copy the photo. Try again, or download it.";
const COPIED = "Photo copied. Paste it into a chat or an email.";

export function setUpSave({ host, photoUrl, displayUrl, originalUrl, current }: SaveHost): { showSave(tile: HTMLElement): void } {
  const downloadLink = byId("download", HTMLAnchorElement);
  const shareButton = byId("share-photo", HTMLButtonElement);
  const { share, hasDownload } = photoButtons({
    isIphone: isIphoneOrIpad({ userAgent: navigator.userAgent, touchPoints: navigator.maxTouchPoints }),
    canShareFiles: canShareFiles(),
    canCopyPhotos: canCopyPhotos(),
  });
  let startedFetch: { id: string; response: Promise<Response> } | null = null;
  let readyPhoto: ReadyPhoto | null = null;

  downloadLink.hidden = !hasDownload;
  shareButton.hidden = share === null;
  if (share) {
    shareButton.setAttribute("aria-label", share.name);
    find(shareButton, ".label").textContent = share.label;
  }
  if (share?.kind === "copy") find(shareButton, "path", SVGPathElement).setAttribute("d", COPY_PHOTO_ICON);

  const servedOriginal = (id: string) => `${photoUrl(id)}/original`;

  // Safari drops the tap's permission for the share sheet if the original takes too long, so start early.
  function startFetch(id: string): Promise<Response> {
    if (startedFetch?.id === id) return startedFetch.response;
    const response = fetchOriginal(servedOriginal(id));
    response.catch(() => {});
    startedFetch = { id, response };
    return response;
  }

  function fileNamed(saveName: string | undefined, id: string, blob: Blob): File {
    const extension = blob.type.split("/")[1] || "jpg";
    return new File([blob], saveName || `${id.slice(0, 8)}.${extension}`, { type: blob.type });
  }

  async function smallerPhoto(id: string, saveName: string | undefined, smaller: SmallerReason): Promise<ReadyPhoto> {
    const response = await fetch(displayUrl(id));
    if (!response.ok) throw new Error(`The display copy answered ${response.status}`);
    return { id, file: fileNamed(saveName?.replace(/\.[^.]*$/, ".jpg"), id, await response.blob()), smaller };
  }

  async function photoToShare({ dataset }: HTMLElement, id: string): Promise<ReadyPhoto> {
    const response = await startFetch(id);
    if (response.status === STILL_ARRIVING) return smallerPhoto(id, dataset.saveName, "still-arriving");
    if (!response.ok) throw new Error(`The original answered ${response.status}`);
    const file = fileNamed(dataset.saveName, id, await response.blob());
    if (!navigator.canShare({ files: [file] })) return smallerPhoto(id, dataset.saveName, "not-shareable");
    return { id, file, smaller: null };
  }

  async function sharePhoto(tile: HTMLElement, id: string): Promise<void> {
    const held = readyPhoto?.id === id ? readyPhoto : null;
    readyPhoto = held;
    try {
      const photo = held ?? (await photoToShare(tile, id));
      readyPhoto = photo;
      await navigator.share({ files: [photo.file] });
      readyPhoto = null;
      host.hideToast(CANT_SHARE);
      if (photo.smaller) host.showToast(smallerCopyWords(photo.smaller));
    } catch (error) {
      const next = afterPhotoShareFailed(error, { isFreshTap: held !== null, hasDownload });
      if (next === "tap-again") return host.showToast(hasDownload ? TAP_TO_SHARE : TAP_TO_SAVE_OR_SHARE);
      readyPhoto = null;
      if (next === "nothing") return;
      console.warn("The photo couldn't be shared", error);
      if (next === "say-so") host.showError(CANT_SHARE);
      else window.location.href = `${servedOriginal(id)}?download=1`;
    } finally {
      startedFetch = null;
    }
  }

  async function copyToClipboard(id: string): Promise<void> {
    try {
      await copyPhoto(displayUrl(id));
      host.hideToast(CANT_COPY);
      host.showToast(COPIED);
    } catch (error) {
      console.warn("The photo couldn't be copied", error);
      host.showError(CANT_COPY);
    }
  }

  shareButton.addEventListener("pointerdown", () => {
    const id = current()?.dataset.id;
    if (share?.kind === "sheet" && id && !shareButton.disabled && readyPhoto?.id !== id) void startFetch(id);
  });

  shareButton.addEventListener("click", async () => {
    const tile = current();
    const id = tile?.dataset.id;
    if (!share || !tile || !id) return;
    await whileBusy(shareButton, () => (share.kind === "sheet" ? sharePhoto(tile, id) : copyToClipboard(id)));
    refocusAfterBusy(shareButton);
  });

  return {
    showSave(tile: HTMLElement): void {
      downloadLink.href = originalUrl(tile.dataset.id ?? "");
      downloadLink.download = tile.dataset.saveName ?? "";
    },
  };
}
