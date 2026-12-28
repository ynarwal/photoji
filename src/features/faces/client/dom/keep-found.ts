import { mapFewAtATime } from "../../../../client/_few-at-a-time";
import { afterShareFailed, heldFor, type HeldFiles } from "../../../../client/_share-selection";
import { zipBlob } from "../../../../client/_zip-blob";
import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { canShareFiles } from "../../../../client/dom/can-share-files";
import { fetchOriginal } from "../../../../client/dom/fetch-original";
import { byId } from "../../../../client/dom/find";
import { saveFile } from "../../../../client/dom/save-file";
import { hideToast, showError, showToast } from "../../../../client/dom/toast";
import type { ZipEntry } from "../../../../core/zip-format";
import { fetchingLabel, fitsOnPhone, keepWays, leftOutText, nextTurn, readyLabel, sharedName, shareTurnLabel } from "../_keep-found";
import { downloadLabel } from "../_photos-im-in";
import { shownPhotos, type FoundPhoto } from "./found-grid";

const CANT_DOWNLOAD = "Couldn’t download the photos. Check your signal and try again.";
const FETCHES_AT_ONCE = 3;
const GONE = 404;
const STILL_ARRIVING = 409;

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

const handedOver = new Set<string>();
let heldFiles: HeldFiles<File> | null = null;
let isChecking = false;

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
  const ids = photos.map(({ id }) => id);
  const turn = nextTurn(ids, handedOver);
  heldFiles = heldFor(heldFiles, turn.ids);
  if (!shareButton.disabled) shareButton.textContent = heldFiles ? readyLabel(verb, heldFiles.files.length) : shareTurnLabel(verb, turn);
  if (!zipButton.disabled) zipButton.textContent = ways.main === "zip" ? downloadLabel(ids.length, isChecking) : "Download a zip";
}

export function showKeep(isCheckRunning: boolean): void {
  isChecking = isCheckRunning;
  const photos = shownPhotos();
  idsInput.value = photos.map(({ id }) => id).join(",");
  keep.hidden = photos.length === 0;
  labelButtons(photos);
}

const photoUrl = ({ id }: FoundPhoto) => `${form.action.replace(/\.zip$/, "")}/${id}`;

type Copy = { response: Response; isSmaller: boolean };
type Wanted = "original" | "display";

async function fetchCopy(photo: FoundPhoto, wanted: Wanted): Promise<Copy | null> {
  const response = await (wanted === "original" ? fetchOriginal(`${photoUrl(photo)}/original`) : fetch(`${photoUrl(photo)}/display`));
  if (response.ok) return { response, isSmaller: false };
  if (response.status === GONE) return null;
  if (wanted === "display" || response.status !== STILL_ARRIVING) throw new Error(`A found photo answered ${response.status}.`);
  const smaller = await fetchCopy(photo, "display");
  return smaller && { ...smaller, isSmaller: true };
}

function sayLeftOut(copies: readonly (Copy | null)[]): void {
  const words = leftOutText({ smaller: copies.filter((copy) => copy?.isSmaller).length, missing: copies.filter((copy) => copy === null).length });
  if (words !== "") showToast(words);
}

const nameOf = ({ saveName }: FoundPhoto, { response }: Copy) => sharedName(saveName, response.headers.get("content-type") ?? "");

async function saveOne(photo: FoundPhoto): Promise<void> {
  const copy = await fetchCopy(photo, "original");
  if (copy) saveFile(await copy.response.blob(), nameOf(photo, copy));
  sayLeftOut([copy]);
}

async function saveZip(photos: readonly FoundPhoto[]): Promise<void> {
  const [newest, ...others] = photos;
  if (!newest) return;
  const first = await fetchCopy(newest, "original");
  const isTooBig = !fitsOnPhone(photos.length, Number(first?.response.headers.get("content-length") ?? 0));
  if (isTooBig) {
    await first?.response.body?.cancel();
    form.submit();
    return;
  }
  const copies: (Copy | null)[] = [];
  const entryOf = (photo: FoundPhoto, fetching: () => Promise<Copy | null>): ZipEntry => {
    const entry: ZipEntry = {
      name: photo.saveName,
      time: photo.takenAt,
      async open() {
        const copy = await fetching();
        zipButton.textContent = fetchingLabel(copies.push(copy), photos.length);
        if (copy) entry.name = nameOf(photo, copy);
        return copy?.response.body ?? null;
      },
    };
    return entry;
  };
  const zip = await zipBlob([entryOf(newest, async () => first), ...others.map((photo) => entryOf(photo, () => fetchCopy(photo, "original")))]);
  if (copies.some((copy) => copy !== null)) saveFile(zip, form.dataset.zip ?? "photos.zip");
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

async function filesOf(photos: readonly FoundPhoto[]): Promise<File[]> {
  let fetched = 0;
  shareButton.textContent = fetchingLabel(fetched, photos.length);
  const copies: (Copy | null)[] = [];
  const files = await mapFewAtATime([...photos], FETCHES_AT_ONCE, async (photo) => {
    const copy = await fetchCopy(photo, ways.sharedCopy);
    const file = await copy?.response.blob();
    copies.push(copy);
    shareButton.textContent = fetchingLabel(++fetched, photos.length);
    return copy && file ? new File([file], nameOf(photo, copy), { type: file.type }) : null;
  });
  sayLeftOut(copies);
  return files.filter((file) => file !== null);
}

function finishTurn(ids: readonly string[]): void {
  heldFiles = null;
  const isStartingAgain = ids.some((id) => handedOver.has(id));
  if (isStartingAgain) handedOver.clear();
  for (const id of ids) handedOver.add(id);
}

async function shareTurn(): Promise<void> {
  const photos = shownPhotos();
  const { ids } = nextTurn(photos.map(({ id }) => id), handedOver);
  const held = heldFor(heldFiles, ids);
  const files = held?.files ?? (await filesOf(photos.filter(({ id }) => ids.includes(id))));
  if (files.length === 0) return finishTurn(ids);
  heldFiles = { ids, files };
  try {
    await navigator.share({ files });
  } catch (error) {
    const failure = afterShareFailed(error);
    const wasRefusedOnAFreshTap = failure === "needs-new-tap" && held !== null;
    if (failure === "failed" || wasRefusedOnAFreshTap) throw error;
    return;
  }
  finishTurn(ids);
  hideToast(CANT_SHARE);
}

shareButton.addEventListener("click", async () => {
  try {
    await whileBusy(shareButton, shareTurn);
  } catch (error) {
    console.error("The found photos couldn't be shared", error);
    heldFiles = null;
    showError(CANT_SHARE);
  }
  labelButtons(shownPhotos());
  refocusAfterBusy(shareButton);
});
