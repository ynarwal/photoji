import { mapFewAtATime } from "../../../../client/_few-at-a-time";
import { afterShareFailed, heldFor, type HeldFiles } from "../../../../client/_share-selection";
import { zipBlob } from "../../../../client/_zip-blob";
import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { canShareFiles } from "../../../../client/dom/can-share-files";
import { fetchOriginal } from "../../../../client/dom/fetch-original";
import { byId } from "../../../../client/dom/find";
import { saveFile } from "../../../../client/dom/save-file";
import { hideToast, showError, showToast } from "../../../../client/dom/toast";
import { fetchingLabel, fitsOnPhone, keepWays, missingText, nextTurn, readyLabel, sharedName, shareTurnLabel } from "../_keep-found";
import { downloadLabel } from "../_photos-im-in";
import { shownPhotos, type FoundPhoto } from "./found-grid";

const CANT_DOWNLOAD = "Couldn’t download the photos. Check your signal and try again.";
const FETCHES_AT_ONCE = 3;
const NOT_THERE = [404, 409];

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

async function fetchCopy(photo: FoundPhoto, copy: "original" | "display"): Promise<Response | null> {
  const response = await (copy === "original" ? fetchOriginal(`${photoUrl(photo)}/original`) : fetch(`${photoUrl(photo)}/display`));
  if (response.ok) return response;
  if (NOT_THERE.includes(response.status)) return null;
  throw new Error(`A found photo answered ${response.status}.`);
}

function sayMissing(count: number): void {
  if (count > 0) showToast(missingText(count));
}

async function saveOne(photo: FoundPhoto): Promise<void> {
  const response = await fetchCopy(photo, "original");
  if (response) saveFile(await response.blob(), photo.saveName);
  else sayMissing(1);
}

async function saveZip(photos: readonly FoundPhoto[]): Promise<void> {
  const [newest, ...others] = photos;
  if (!newest) return;
  const first = await fetchCopy(newest, "original");
  const firstBytes = Number(first?.headers.get("content-length") ?? 0);
  const isTooBig = !fitsOnPhone(photos.length, firstBytes);
  if (isTooBig) {
    await first?.body?.cancel();
    form.submit();
    return;
  }
  let fetched = 0;
  let missing = 0;
  const opened = (response: Response | null) => {
    zipButton.textContent = fetchingLabel(++fetched, photos.length);
    if (!response) missing++;
    return response?.body ?? null;
  };
  const entries = [
    { name: newest.saveName, time: newest.takenAt, open: async () => opened(first) },
    ...others.map((photo) => ({ name: photo.saveName, time: photo.takenAt, open: async () => opened(await fetchCopy(photo, "original")) })),
  ];
  const zip = await zipBlob(entries);
  if (missing < photos.length) saveFile(zip, form.dataset.zip ?? "photos.zip");
  sayMissing(missing);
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
  const files = await mapFewAtATime([...photos], FETCHES_AT_ONCE, async (photo) => {
    const response = await fetchCopy(photo, ways.sharedCopy);
    const file = await response?.blob();
    shareButton.textContent = fetchingLabel(++fetched, photos.length);
    return file ? new File([file], sharedName(photo.saveName, file.type), { type: file.type }) : null;
  });
  return files.filter((file) => file !== null);
}

async function shareTurn(): Promise<void> {
  const photos = shownPhotos();
  const { ids } = nextTurn(photos.map(({ id }) => id), handedOver);
  const held = heldFor(heldFiles, ids);
  const files = held?.files ?? (await filesOf(photos.filter(({ id }) => ids.includes(id))));
  const missing = ids.length - files.length;
  if (files.length === 0) return sayMissing(missing);
  heldFiles = { ids, files };
  try {
    await navigator.share({ files });
  } catch (error) {
    const failure = afterShareFailed(error);
    const wasRefusedOnAFreshTap = failure === "needs-new-tap" && held !== null;
    if (failure === "failed" || wasRefusedOnAFreshTap) throw error;
    return;
  }
  heldFiles = null;
  const isStartingAgain = ids.some((id) => handedOver.has(id));
  if (isStartingAgain) handedOver.clear();
  for (const id of ids) handedOver.add(id);
  hideToast(CANT_SHARE);
  sayMissing(missing);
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
