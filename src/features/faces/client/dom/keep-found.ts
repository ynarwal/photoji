import { fetchingLabel, type NoCopy } from "../../../../client/_share-turns";
import { zipBlob } from "../../../../client/_zip-blob";
import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { canShareFiles } from "../../../../client/dom/can-share-files";
import { fetchCopy, type Copy } from "../../../../client/dom/fetch-copy";
import { byId } from "../../../../client/dom/find";
import { saveFile } from "../../../../client/dom/save-file";
import { createShareTurns, nameOf, sayLeftOut } from "../../../../client/dom/share-turns";
import { hideToast, showError } from "../../../../client/dom/toast";
import type { ZipEntry } from "../../../../core/zip-format";
import { fitsOnPhone, keepWays } from "../_keep-found";
import { downloadLabel } from "../_photos-im-in";
import { shownPhotos, type FoundPhoto } from "./found-grid";

const CANT_DOWNLOAD = "Couldn’t download the photos. Check your signal and try again.";

const keep = byId("found-keep");
const form = byId("found-download", HTMLFormElement);
const idsInput = byId("found-ids", HTMLInputElement);
const zipButton = byId("found-download-button", HTMLButtonElement);
const shareButton = byId("found-share", HTMLButtonElement);
const hint = byId("found-keep-hint");

const ways = keepWays({
  userAgent: navigator.userAgent,
  touchPoints: navigator.maxTouchPoints,
  canShareFiles: canShareFiles(),
  isHomeScreenApp: "standalone" in navigator && navigator.standalone === true,
});
const verb = ways.main === "share" ? "Save or share" : "Share";
const CANT_SHARE = `Couldn’t share the photos. ${ways.hasZip ? "Try again, or download them instead." : "Try again."}`;

let isChecking = false;

const photoUrl = ({ id }: FoundPhoto) => `${form.action.replace(/\.zip$/, "")}/${id}`;
const shareTurns = createShareTurns({ button: shareButton, verb, wanted: ways.sharedCopy, cantShare: CANT_SHARE, photoUrl, photos: async () => shownPhotos() });

if (ways.main === "share") {
  form.before(shareButton);
  shareButton.classList.remove("secondary");
  zipButton.classList.add("secondary");
}
shareButton.hidden = !ways.hasShare;
form.hidden = !ways.hasZip;
hint.textContent = ways.hint;
hint.hidden = ways.hint === "";

function labelButtons(photos: readonly FoundPhoto[]): void {
  shareTurns.label(photos);
  if (!zipButton.disabled) zipButton.textContent = ways.main === "zip" ? downloadLabel(photos.length, isChecking) : "Download a zip";
}

export function showKeep(isCheckRunning: boolean): void {
  isChecking = isCheckRunning;
  const photos = shownPhotos();
  idsInput.value = photos.map(({ id }) => id).join(",");
  keep.hidden = photos.length === 0;
  labelButtons(photos);
}

async function saveOne(photo: FoundPhoto): Promise<void> {
  const copy = await fetchCopy(photoUrl(photo), "original");
  if (typeof copy !== "string") saveFile(await copy.response.blob(), nameOf(photo, copy));
  sayLeftOut([copy]);
}

async function saveZip(photos: readonly FoundPhoto[]): Promise<void> {
  const [newest, ...others] = photos;
  if (!newest) return;
  const first = await fetchCopy(photoUrl(newest), "original");
  const firstResponse = typeof first === "string" ? null : first.response;
  const isTooBig = !fitsOnPhone(photos.length, Number(firstResponse?.headers.get("content-length") ?? 0));
  if (isTooBig) {
    await firstResponse?.body?.cancel();
    form.submit();
    return;
  }
  const copies: (Copy | NoCopy)[] = [];
  const entryOf = (photo: FoundPhoto, fetching: () => Promise<Copy | NoCopy>): ZipEntry => {
    const entry: ZipEntry = {
      name: photo.saveName,
      time: photo.takenAt,
      async open() {
        const copy = await fetching();
        zipButton.textContent = fetchingLabel(copies.push(copy), photos.length);
        if (typeof copy === "string") return null;
        entry.name = nameOf(photo, copy);
        return copy.response.body;
      },
    };
    return entry;
  };
  const zip = await zipBlob([entryOf(newest, async () => first), ...others.map((photo) => entryOf(photo, () => fetchCopy(photoUrl(photo), "original")))]);
  if (copies.some((copy) => typeof copy !== "string")) saveFile(zip, form.dataset.zip ?? "photos.zip");
  sayLeftOut(copies);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const photos = shownPhotos();
  const [only, ...others] = photos;
  if (!only) return;
  try {
    await whileBusy(zipButton, () => (others.length === 0 ? saveOne(only) : saveZip(photos)));
    hideToast(CANT_DOWNLOAD);
  } catch (error) {
    console.error("The found photos couldn't be downloaded", error);
    showError(CANT_DOWNLOAD);
  }
  labelButtons(shownPhotos());
  refocusAfterBusy(zipButton);
});
