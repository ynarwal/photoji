import { leftOutText } from "../../../../client/_share-turns";
import { fetchCopy } from "../../../../client/dom/fetch-copy";
import { canShareFiles } from "../../../../client/dom/can-share-files";
import { byId, find } from "../../../../client/dom/find";
import { saveFile } from "../../../../client/dom/save-file";
import { nameOf, sayLeftOut } from "../../../../client/dom/share-turns";
import { hideToast, showError, showToast } from "../../../../client/dom/toast";
import { countedPhotos } from "../../../../core/counted-photos";
import { pickedDownload, saveWays, type SavingDevice } from "../_save-ways";
import { pickedPhotos } from "./photos-to-save";
import { canWriteFolder } from "./save-folder";
import { addSaveButtons } from "./save-buttons";

const CANT_SAVE_PHOTO = "Couldn’t download the photo. Check your signal and try again.";

export type Downloads = { downloadPicked(ids: string[]): Promise<void> };

const device: SavingDevice = {
  isSample: location.pathname === "/demo",
  userAgent: navigator.userAgent,
  touchPoints: navigator.maxTouchPoints,
  isTouchFirst: matchMedia("(pointer: coarse)").matches,
  canShareFiles: canShareFiles(),
  canWriteFolder: canWriteFolder(),
};

async function savePhoto(token: string, id: string): Promise<void> {
  try {
    const { photos: [photo], waiting } = pickedPhotos([id]);
    if (!photo) return showToast(leftOutText({ waiting }));
    const copy = await fetchCopy(`/e/${token}/photos/${id}`, "original-only");
    if (typeof copy !== "string") saveFile(await copy.response.blob(), nameOf(photo, copy));
    sayLeftOut([copy]);
    hideToast(CANT_SAVE_PHOTO);
  } catch (error) {
    console.warn("The photo couldn't be downloaded", error);
    showError(CANT_SAVE_PHOTO);
  }
}

function startZip(address: string): void {
  const link = document.createElement("a");
  link.href = address;
  link.download = "";
  document.body.append(link);
  link.click();
  link.remove();
}

export function setUpDownloadSheet(token: string): Downloads {
  const zipOf = (ids: readonly string[]) => `/e/${token}/photos.zip?ids=${ids.join(",")}`;
  const sheet = document.getElementById("download-sheet");
  const openPicked = sheet instanceof HTMLDialogElement ? setUpSheet(sheet, token, zipOf) : null;
  return {
    async downloadPicked(ids) {
      const way = pickedDownload(device, ids.length);
      const [only = ""] = ids;
      if (way === "photo") await savePhoto(token, only);
      else if (way === "sheet" && openPicked) openPicked(ids);
      else startZip(zipOf(ids));
    },
  };
}

function setUpSheet(sheet: HTMLDialogElement, token: string, zipOf: (ids: readonly string[]) => string): (ids: string[]) => void {
  const title = find(sheet, "#download-title");
  const summary = find(sheet, "#download-summary");
  const wifi = find(sheet, "#download-wifi");
  const zipLink = byId("download-start", HTMLAnchorElement);
  const emailForm = sheet.querySelector<HTMLElement>("#email-zip");
  const everything = { title: title.textContent, zip: zipLink.href, hasWifiHint: !wifi.hidden };
  const saveButtons = addSaveButtons({ sheet, token, device, ways: saveWays(device), zipLink, hint: byId("download-zip") });
  let isForEvery = true;

  // Photos come and go after the page has loaded, and only the server knows how big they all are.
  async function showCurrentCount(): Promise<void> {
    const html = await fetch(location.pathname + location.search, { cache: "no-store" }).then((res) => (res.ok ? res.text() : null)).catch(() => null);
    const now = html === null ? null : new DOMParser().parseFromString(html, "text/html").querySelector<HTMLElement>("#download-sheet");
    if (!now) return;
    sheet.dataset.count = now.dataset.count;
    const words = find(now, "#download-summary").textContent;
    if (summary.textContent !== words) summary.textContent = words;
    everything.title = find(now, "#download-title").textContent;
    everything.hasWifiHint = !find(now, "#download-wifi").hidden;
    if (isForEvery && !saveButtons.isSaving()) showWords(null);
  }

  function showWords(picked: string[] | null): void {
    isForEvery = picked === null;
    const words = picked === null ? everything.title : `Download ${countedPhotos(picked.length)}`;
    if (title.textContent !== words) title.textContent = words;
    summary.hidden = picked !== null;
    wifi.hidden = picked !== null || !everything.hasWifiHint;
    zipLink.href = picked === null ? everything.zip : zipOf(picked);
    if (emailForm) emailForm.hidden = picked !== null;
    saveButtons.explain(picked === null ? Number(sheet.dataset.count) : picked.length);
  }

  // A save that is still running keeps the sheet, so there is always a way back to its Stop button.
  function open(picked: string[] | null): void {
    if (!saveButtons.isSaving()) {
      showWords(picked);
      saveButtons.offer(picked);
    }
    sheet.showModal();
  }

  byId("download-all").addEventListener("click", (e) => {
    // Photos that arrived after the page loaded aren't in the summary; download directly.
    if (sheet.dataset.count === "0") return;
    e.preventDefault();
    open(null);
    void showCurrentCount();
  });
  byId("download-close").addEventListener("click", () => sheet.close());
  zipLink.addEventListener("click", () => sheet.close());
  return open;
}
