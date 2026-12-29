// The "Photos I'm in" tab: the selfie sheet, the check on this phone, and the photos it finds. Nothing about the face leaves the phone.
// The guest's face numbers and the check's progress are kept on the phone, so the check picks up where it stopped.

import { refocusAfterBusy, whileBusy } from "../../../client/dom/busy";
import { byId } from "../../../client/dom/find";
import { hideToast, showError } from "../../../client/dom/toast";
import { scoreRecords } from "./_face-records";
import { addedSince, addSelfie, canAddSelfie, foundTitle, isFound, isQuarter, progressText, resumeCheck, selfieProblem, shouldLookAgain, slowReason, type SavedCheck } from "./_photos-im-in";
import { createCheckStore } from "./dom/check-store";
import { createFaceChecker, type FaceChecker } from "./dom/face-checker";
import { addTiles, keepOnly } from "./dom/found-grid";
import { isTabOpen, openTab, tab } from "./dom/found-tab";
import { holdSelfie, isSelfieHeld, leaveSelfie, letSelfieGo } from "./dom/found-moment";
import * as view from "./dom/found-view";
import { saveOptin } from "./dom/optin";
import { createPhotoLister, type EventPhotos } from "./dom/photo-list";
import { scanOnPhone } from "./dom/scan-on-phone";
import { isSelfieSheetOpen, openCamera, openSelfieSheet, refuseSelfie, saySelfie, setUpSelfieSheet } from "./dom/selfie-sheet";

const CANT_SAVE = "Couldn’t save your choice. Check your signal and try again.";
const CANT_LOOK = "Couldn’t look for you. Check your signal, then try again.";

const section = byId("found");
const more = byId("found-more");

const { token = "", worker = "", event = "", opted = "", first = "" } = section.dataset;
const opensFirst = first === "1";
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
let lastLooked = 0;

function openSheet(toAdd: boolean): void {
  adding = toAdd;
  letSelfieGo();
  openSelfieSheet();
  if (opensFirst) getReady();
}

function getReady(): void {
  lister.startEarly();
  warmChecker ??= createFaceChecker(worker);
  warmChecker.useFaces([]).catch(() => {});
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
  view.showStart();
  if (isTabOpen() && document.activeElement === document.body) view.focusStart();
}

function keep(check: SavedCheck): void {
  kept = check;
  more.hidden = !canAddSelfie(check);
  store.save(check);
}

// Checks only the photos this check hasn't, saving after each one. firstReady settles once the first checker holds the face.
async function checkPhotos(run: number, check: SavedCheck, { tiles, list }: EventPhotos, checkedBefore: readonly string[], firstReady: GetReady): Promise<void> {
  const [first, second] = checkers;
  if (!first || !second) return;
  const { photos, cipher, hasKeyId } = await list;
  if (run !== current) return;
  const ids = photos.map(({ id }) => id);
  const { checked, found, toCheck } = resumeCheck(check, ids);
  const done = new Set(checked);
  const matched = new Set(found);
  const save = () => keep({ faces: check.faces, checked: [...done], found: ids.filter((id) => matched.has(id)) });
  save();
  keepOnly(matched);
  view.showFound("checking");
  const shown: Promise<void>[] = [];
  const showChecked = () => view.showProgress(progressText(done.size, ids.length), done.size, ids.length);
  const showTiles = (foundIds: readonly string[]) =>
    tiles.take(foundIds, (ready) => {
      if (run !== current) return;
      addTiles(ready, ids);
      view.showFound("checking");
      leaveSelfie();
    });
  showChecked();
  const unchecked = new Set(toCheck);
  const scores = cipher ? await scoreRecords(cipher, Number(event), photos.filter(({ id }) => unchecked.has(id)), check.faces) : new Map<string, number>();
  if (run !== current) return;
  const foundAtOnce = [...scores].filter(([, score]) => isFound(score)).map(([id]) => id);
  for (const id of scores.keys()) done.add(id);
  for (const id of foundAtOnce) matched.add(id);
  if (scores.size > 0) save();
  showChecked();
  await showTiles(foundAtOnce);
  if (run !== current) return;
  const onPhone = toCheck.filter((id) => !scores.has(id));
  view.showSlow(slowReason({ hasKeyId, hasKey: cipher !== null, unprepared: onPhone.length, total: ids.length }));
  if (onPhone.length > 0) leaveSelfie();
  // A photo that failed isn't saved as checked, so the next visit tries it again.
  const onScore = (id: string, score: number | null) => {
    if (run !== current || score === null) return;
    done.add(id);
    showChecked();
    if (isFound(score)) {
      matched.add(id);
      shown.push(showTiles([id]));
    }
    if (isQuarter(done.size, ids.length)) view.announce(`${progressText(done.size, ids.length)}. ${foundTitle(matched.size, "checking")}.`);
    save();
  };
  await scanOnPhone({ token, ids: onPhone, faces: check.faces, checkers: [first, second], firstReady, isCurrent: () => run === current, onScore });
  await Promise.all(shown);
  if (run !== current) return;
  more.hidden = !canAddSelfie(check);
  view.showOutcome({ total: ids.length, missed: ids.length - done.size, added: new Set(addedSince(ids, checkedBefore)) });
  leaveSelfie();
}

// A locked phone pauses the check.
async function runCheck(run: number, check: SavedCheck, photos: EventPhotos, checkedBefore: readonly string[], firstReady: GetReady): Promise<void> {
  running = run;
  lastLooked = Date.now();
  const awake = await navigator.wakeLock?.request("screen").catch(() => null);
  try {
    await checkPhotos(run, check, photos, checkedBefore, firstReady);
  } finally {
    if (running === run) running = -1;
    await awake?.release();
  }
}

// Shows the photos found before straight away, then checks only the ones not checked yet.
async function carryOn(check: SavedCheck, checkedBefore: readonly string[], first = createFaceChecker(worker)): Promise<void> {
  const isRunning = running === current;
  if (isRunning) return;
  stopCheck();
  const run = current;
  running = run;
  checkers = [first, createFaceChecker(worker)];
  let faces: Promise<void> | null = null;
  const firstReady = () => (faces ??= first.useFaces(check.faces));
  view.showResults();
  view.showProgress("Looking for new photos…");
  const photos = lister.take();
  await photos.tiles.take(check.found, (ready) => {
    if (run !== current) return;
    addTiles(ready, check.found);
    view.showFound("checking");
  });
  if (run !== current) return;
  await runCheck(run, check, photos, checkedBefore, firstReady);
}

async function resumeKept(): Promise<void> {
  if (!kept) return;
  try {
    await carryOn(kept, kept.checked);
  } catch (error) {
    running = -1;
    view.showStopped(error);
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
  if (kept) view.hideStart();
  else view.showStart();
}

async function useSelfie(file: File): Promise<void> {
  const isSaved = await (optinSaved ?? saveOptin(token, true));
  optinSaved = null;
  if (!isSaved) {
    refuseSelfie(CANT_SAVE);
    return;
  }
  saySelfie("Getting ready. The first time downloads about 15 MB.");
  const first = warmChecker ?? createFaceChecker(worker);
  warmChecker = first;
  const { faces, face } = await first.readSelfie(file);
  const problem = selfieProblem(face ? faces : 0);
  if (problem || !face) {
    refuseSelfie(problem ?? "");
    return;
  }
  warmChecker = null;
  const isSecond = adding && kept !== null && canAddSelfie(kept);
  if (isSecond && kept) {
    const check = addSelfie(kept, face);
    stopCheck();
    keep(check);
    holdSelfie();
    leaveSelfie();
    await carryOn(check, [], first);
    return;
  }
  stopCheck();
  checkers = [first, createFaceChecker(worker)];
  const check: SavedCheck = { faces: [face], checked: [], found: [] };
  keep(check);
  view.startOver();
  running = current;
  view.showFound("checking");
  saySelfie("Checking the photos…");
  holdSelfie();
  await runCheck(current, check, lister.take(), [], () => Promise.resolve());
}

const restored = restore();

tab.addEventListener("click", async () => {
  openTab();
  await restored;
  if (kept) await resumeKept();
  else if (!view.areResultsShown()) openSheet(false);
});
for (const id of ["found-begin", "found-retry"]) {
  byId(id, HTMLButtonElement).addEventListener("click", () => {
    openSheet(false);
    if (opensFirst) openCamera();
  });
}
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

setUpSelfieSheet({
  // Tapping is the opt-in. It is saved while the camera opens, since the camera needs the tap itself.
  onAsk() {
    optinSaved = saveOptin(token, true);
    getReady();
  },
  async onPicture(file) {
    try {
      await useSelfie(file);
    } catch (error) {
      const wasSelfieRead = isSelfieHeld() || !isSelfieSheetOpen();
      if (wasSelfieRead) {
        view.showStopped(error);
        return leaveSelfie();
      }
      console.error("The selfie couldn't be read", error);
      refuseSelfie(CANT_LOOK);
    }
  },
  onLeft() {
    warmChecker?.stop();
    if (warmChecker) lister.forget();
    warmChecker = null;
  },
});

document.addEventListener("visibilitychange", () => {
  const isLookingAtFound = !document.hidden && isTabOpen() && document.querySelector("dialog[open]") === null;
  if (isLookingAtFound && kept && shouldLookAgain({ now: Date.now(), lastLooked })) void resumeKept();
});
if (isTabOpen()) addEventListener("DOMContentLoaded", openTab);
void restored.then(() => {
  if (isTabOpen()) void resumeKept();
});
