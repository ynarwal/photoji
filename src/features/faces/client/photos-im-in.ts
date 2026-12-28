// The "Photos I'm in" tab: the selfie sheet, the check on this phone, and the photos it finds. Nothing about the face leaves the phone.
// The guest's face numbers and the check's progress are kept on the phone, so the check picks up where it stopped.

import { refocusAfterBusy, whileBusy } from "../../../client/dom/busy";
import { byId } from "../../../client/dom/find";
import { hideToast, showError } from "../../../client/dom/toast";
import { scoreRecords } from "./_face-records";
import { addSelfie, canAddSelfie, isFound, progressText, resumeCheck, selfieProblem, slowReason, uncheckedText, type SavedCheck } from "./_photos-im-in";
import { createCheckStore } from "./dom/check-store";
import { createFaceChecker, type FaceChecker } from "./dom/face-checker";
import { tilesFor } from "./dom/event-photos";
import { isTabOpen, openTab, tab } from "./dom/found-tab";
import { onDownload, showDownload } from "./dom/found-download";
import { addTiles, isGridEmpty, keepOnly, shownIds, showOnly } from "./dom/found-grid";
import { saveOptin } from "./dom/optin";
import { createPhotoLister } from "./dom/photo-list";
import { scanOnPhone } from "./dom/scan-on-phone";

const CANT_SAVE = "Couldn’t save your choice. Check your signal and try again.";

const section = byId("found");
const start = byId("found-start");
const results = byId("found-results");
const progress = byId("found-progress");
const slow = byId("found-slow");
const none = byId("found-none");
const more = byId("found-more");
const sheet = byId("selfie-sheet", HTMLDialogElement);
const sheetStatus = byId("selfie-status");
const takeSelfie = byId("selfie-take", HTMLButtonElement);
const selfieInput = byId("selfie-input", HTMLInputElement);

const { token = "", worker = "", event = "", opted = "" } = section.dataset;
const store = createCheckStore(Number(event));
const lister = createPhotoLister(Number(event), token);

type GetReady = () => Promise<unknown>;

// Each check gets a number; a check whose number is no longer current has been stopped and changes nothing.
let current = 0;
let running = -1;
let checkers: FaceChecker[] = [];
let optinSaved: Promise<boolean> | null = null;
// What this phone has for this event, or null before a selfie.
let kept: SavedCheck | null = null;
// Whether the open sheet adds a second selfie rather than starting again.
let adding = false;
let warmChecker: FaceChecker | null = null;

function openSheet(toAdd: boolean): void {
  adding = toAdd;
  sheetStatus.textContent = "";
  takeSelfie.disabled = false;
  sheet.showModal();
}

function stopCheck(): void {
  current++;
  for (const checker of checkers) checker.stop();
  checkers = [];
}

// Turning it off deletes everything this phone kept for the event.
function emptyTab(): void {
  stopCheck();
  kept = null;
  more.hidden = true;
  void store.forget();
  showOnly([]);
  refreshDownload();
  progress.textContent = "";
  slow.hidden = true;
  none.hidden = true;
  results.hidden = true;
  start.hidden = false;
}

function showResults(): void {
  none.hidden = true;
  start.hidden = true;
  results.hidden = false;
}

function keep(check: SavedCheck): void {
  kept = check;
  more.hidden = !canAddSelfie(check);
  store.save(check);
}

// The button downloads exactly the photos the grid shows.
function refreshDownload(): void {
  showDownload(shownIds(), running !== -1 && running === current);
}

// Checks only the photos this check hasn't, saving after each one. firstReady settles once the first checker holds the face.
async function checkPhotos(run: number, check: SavedCheck, firstReady: GetReady): Promise<void> {
  const [first, second] = checkers;
  if (!first || !second) return;
  const { photos, cipher, hasKeyId } = await lister.take();
  if (run !== current) return;
  const ids = photos.map(({ id }) => id);
  const { checked, found, toCheck } = resumeCheck(check, ids);
  const done = new Set(checked);
  const matched = new Set(found);
  const save = () => keep({ faces: check.faces, checked: [...done], found: ids.filter((id) => matched.has(id)) });
  save();
  keepOnly(matched);
  refreshDownload();
  const tiles: Promise<void>[] = [];
  progress.textContent = progressText(done.size, ids.length);
  const showTiles = async (foundIds: readonly string[]) => {
    await addTiles(token, foundIds, ids, () => run === current);
    if (run === current) refreshDownload();
  };
  const unchecked = new Set(toCheck);
  const scores = cipher ? await scoreRecords(cipher, Number(event), photos.filter(({ id }) => unchecked.has(id)), check.faces) : new Map<string, number>();
  if (run !== current) return;
  const foundAtOnce = [...scores].filter(([, score]) => isFound(score)).map(([id]) => id);
  for (const id of scores.keys()) done.add(id);
  for (const id of foundAtOnce) matched.add(id);
  if (scores.size > 0) save();
  progress.textContent = progressText(done.size, ids.length);
  await showTiles(foundAtOnce);
  if (run !== current) return;
  const onPhone = toCheck.filter((id) => !scores.has(id));
  const reason = slowReason({ hasKeyId, hasKey: cipher !== null, unprepared: onPhone.length, total: ids.length });
  slow.textContent = reason;
  slow.hidden = reason === null;
  // A photo that failed isn't saved as checked, so the next visit tries it again.
  const onScore = (id: string, score: number | null) => {
    if (run !== current || score === null) return;
    done.add(id);
    progress.textContent = progressText(done.size, ids.length);
    if (isFound(score)) {
      matched.add(id);
      tiles.push(showTiles([id]));
    }
    save();
  };
  await scanOnPhone({ token, ids: onPhone, faces: check.faces, checkers: [first, second], firstReady, isCurrent: () => run === current, onScore });
  await Promise.all(tiles);
  if (run !== current) return;
  slow.hidden = true;
  const missed = ids.length - done.size;
  if (missed > 0) progress.textContent = uncheckedText(missed);
  none.hidden = ids.length === 0 || missed > 0 || !isGridEmpty();
}

// A locked phone pauses the check.
async function runCheck(run: number, check: SavedCheck, firstReady: GetReady): Promise<void> {
  running = run;
  const awake = await navigator.wakeLock?.request("screen").catch(() => null);
  try {
    await checkPhotos(run, check, firstReady);
  } finally {
    if (running === run) running = -1;
    if (run === current) refreshDownload();
    await awake?.release();
  }
}

// Shows the photos found before straight away, then checks only the ones not checked yet.
async function carryOn(check: SavedCheck, first = createFaceChecker(worker)): Promise<void> {
  const isRunning = running === current;
  if (isRunning) return;
  stopCheck();
  const run = current;
  running = run;
  checkers = [first, createFaceChecker(worker)];
  let faces: Promise<void> | null = null;
  const firstReady = () => (faces ??= first.useFaces(check.faces));
  showResults();
  progress.textContent = "Looking for new photos…";
  const tiles = await tilesFor(token, check.found);
  if (run !== current) return;
  showOnly(tiles);
  refreshDownload();
  await runCheck(run, check, firstReady);
}

async function resumeKept(): Promise<void> {
  if (!kept) return;
  try {
    await carryOn(kept);
  } catch (error) {
    progress.textContent = `It stopped: ${error instanceof Error ? error.message : "unknown error"}`;
  }
}

// A guest who turned it off since keeps nothing here.
async function restore(): Promise<void> {
  if (opted !== "true") {
    await store.forget();
    return;
  }
  kept = await store.read();
  more.hidden = kept === null || !canAddSelfie(kept);
}

async function useSelfie(file: File): Promise<void> {
  const isSaved = await (optinSaved ?? saveOptin(token, true));
  optinSaved = null;
  if (!isSaved) {
    sheetStatus.textContent = CANT_SAVE;
    return;
  }
  sheetStatus.textContent = "Getting ready. The first time downloads about 15 MB.";
  const first = warmChecker ?? createFaceChecker(worker);
  warmChecker = first;
  const { faces, face } = await first.readSelfie(file);
  const problem = selfieProblem(faces);
  if (problem || !face) {
    sheetStatus.textContent = problem ?? selfieProblem(0);
    return;
  }
  warmChecker = null;
  const isSecond = adding && kept !== null && canAddSelfie(kept);
  if (isSecond && kept) {
    const check = addSelfie(kept, face);
    stopCheck();
    keep(check);
    sheet.close();
    await carryOn(check, first);
    return;
  }
  stopCheck();
  checkers = [first, createFaceChecker(worker)];
  const check: SavedCheck = { faces: [face], checked: [], found: [] };
  keep(check);
  showOnly([]);
  refreshDownload();
  progress.textContent = "Finding this event’s photos…";
  showResults();
  sheet.close();
  await runCheck(current, check, () => Promise.resolve());
}

const restored = restore();

tab.addEventListener("click", async () => {
  openTab();
  await restored;
  if (kept) await resumeKept();
  else if (results.hidden) openSheet(false);
});
byId("found-begin", HTMLButtonElement).addEventListener("click", () => openSheet(false));
byId("found-again", HTMLButtonElement).addEventListener("click", () => openSheet(false));
byId("found-add", HTMLButtonElement).addEventListener("click", () => openSheet(true));
const turnOff = byId("found-off", HTMLButtonElement);
turnOff.addEventListener("click", async () => {
  const isSaved = await whileBusy(turnOff, () => saveOptin(token, false));
  if (!isSaved) {
    refocusAfterBusy(turnOff);
    showError(CANT_SAVE);
    return;
  }
  hideToast(CANT_SAVE);
  emptyTab();
});
document.getElementById("optin-switch")?.addEventListener("change", (e) => {
  const isTurnedOff = e.target instanceof HTMLInputElement && !e.target.checked;
  if (isTurnedOff) emptyTab();
});
onDownload(refreshDownload);
// Tapping is the opt-in. It is saved while the camera opens, since the camera needs the tap itself.
takeSelfie.addEventListener("click", () => {
  sheetStatus.textContent = "";
  optinSaved = saveOptin(token, true);
  selfieInput.click();
  lister.startEarly();
  warmChecker ??= createFaceChecker(worker);
  warmChecker.useFaces([]).catch(() => {});
});
sheet.addEventListener("close", () => {
  const isReadingSelfie = takeSelfie.disabled;
  if (isReadingSelfie || !warmChecker) return;
  warmChecker.stop();
  warmChecker = null;
  lister.forget();
});
selfieInput.addEventListener("change", async () => {
  const file = selfieInput.files?.[0];
  if (!file) return;
  takeSelfie.disabled = true;
  try {
    await useSelfie(file);
  } catch (error) {
    const message = `It stopped: ${error instanceof Error ? error.message : "unknown error"}`;
    if (sheet.open) sheetStatus.textContent = message;
    else progress.textContent = message;
  } finally {
    selfieInput.value = "";
    takeSelfie.disabled = false;
  }
});
if (isTabOpen()) addEventListener("DOMContentLoaded", openTab);
void restored.then(() => {
  if (isTabOpen()) void resumeKept();
});
