// The guest page's upload queue: picks, resizing, retries and the IndexedDB store of unsent photos.
// It talks to the inline page script through the "photo-uploaded" and "unsent-removed" events on document, and reads the target album from document.body.dataset.uploadAlbum.
import { byId } from "../../../client/dom/find";
import { showNotice } from "../../../client/dom/toast";
import { createPreparer } from "./dom/preparer";
import { FileGone, type Prepared } from "./_prepare";
import { cantOpenMessage, fileGoneMessage, refusalMessage } from "./_refusal";
import { createReadyPhotos, isReady, NOT_READY, preparedAtOnce } from "./_ready-photos";
import { newFiles } from "./_picked-files";
import { afterClosing, uploadDetail } from "./_upload-detail";
import { setUpFolderUploads, type AddOptions } from "./dom/folder-uploads";
import { setUpPickFiles } from "./dom/pick-files";
import type { UploadState } from "./_tile-state";
import { createKeptFiles } from "./_kept-files";
import { createUnsentStore, isReadable } from "./dom/unsent-store";
import { readPhotoDetails } from "./_exif";
import { createWakeLock } from "./_wake-lock";
import { createUploadStatus } from "./_upload-status";
import { createUploadSlots } from "./_upload-slots";
import { startsAgain, waitingForSignal } from "./_signal";
import { heldBack } from "./_queue-stop";
import { connectionDropped, findKnown, permanent, sendPhoto, uploadRoute, type Saved, type UploadError } from "./dom/send-photo";
import { createItem, handOverThumb, showProgress, showState, showThumb, type Item, type Picked } from "./dom/unsent-item";
import { createUnsentSheet } from "./dom/unsent-sheet";
import { reportFailure } from "./dom/report-failure";

const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 30000;
const MAX_AUTO_RETRIES = 6;
const LIMIT_RETRY_MS = 5 * 60 * 1000;
const SLOW_AFTER_MS = 15000;
const BUZZ_MS = 30;
const CANT_KEEP_ALL = "This browser has no room to keep all your photos. Leave this page open until they’re uploaded.";

const pick = byId("pick", HTMLInputElement);
const token = pick.dataset.token!;
const maxBytes = Number(pick.dataset.maxBytes);
const heicUrl = pick.dataset.heicUrl!;
const prepareWorkerUrl = pick.dataset.prepareWorkerUrl!;
const grid = byId("grid");
const status = byId("status");
const uploadAnnounce = byId("upload-announce");
const detailLine = byId("upload-detail");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const unsent: Item[] = [];
let total = 0;
let finished = 0;
let failed = 0;
let blocked = 0;
let uploadedEarlier = 0;
let isConnectionLost = false;
let lastProgressAt = Date.now();
const slots = createUploadSlots();

function retryAllFailed(): void {
  if (unsent.some((i) => i.needsName)) asksForName();
  const retried = unsent.filter((i) => i.state === "failed" && !i.final && !i.needsName);
  for (const item of retried) item.isReported = false;
  retryItems(retried);
}

const renderStatus = createUploadStatus({
  status, bar: byId("bar"),
  announcer: uploadAnnounce,
  makeRetryButton: () => document.createElement("button"),
  retryAll: retryAllFailed,
  onAllUploaded: () => {
    if (reducedMotion.matches) return;
    navigator.vibrate?.(BUZZ_MS);
  },
});

function showStatus(): void {
  const waitingOnLimit = unsent.some((i) => i.state === "failed" && i.limited);
  const isEventFull = unsent.some((i) => i.state === "failed" && i.full);
  const isStalled = isSending() && navigator.onLine && Date.now() - lastProgressAt >= SLOW_AFTER_MS;
  const waiting = waitingForSignal({
    isOnline: navigator.onLine,
    isConnectionLost,
    pending: total - finished - failed - blocked,
    restartable: unsent.filter(startsAgain).length,
  });
  const counts = { total, finished, failed, blocked, waitingOnLimit, isEventFull, whyNotStarted: unsent.find((i) => i.state === "failed" && i.notStarted)?.reason, slow: isStalled, waitingForSignal: waiting };
  renderStatus(counts);
  const detail = uploadDetail(counts, uploadedEarlier, afterClosing(unsent));
  detailLine.hidden = detail === null;
  if (detail) detailLine.textContent = `${detail.counts}. ${detail.advice}`;
}

const atOnce = preparedAtOnce({ cores: navigator.hardwareConcurrency, hasMouse: matchMedia("(pointer: fine)").matches });
const prepare = createPreparer(prepareWorkerUrl, heicUrl, atOnce);

async function makeCopies(file: File): Promise<Prepared> {
  try {
    return await prepare(file);
  } catch (error) {
    throw (await isReadable(file)) ? error : new FileGone();
  }
}

const kept = createKeptFiles({ store: createUnsentStore(token), token, unsent, onCantKeepAll: () => showNotice(CANT_KEEP_ALL) });

function addUnsent(picked: Picked): Item {
  const item = createItem(picked);
  item.open.addEventListener("click", () => unsentSheet.open(item));
  unsent.push(item);
  total++;
  setState(item, "waiting");
  grid.prepend(item.tile);
  return item;
}

const getNextReady = createReadyPhotos<Item>({
  unsent,
  makeCopies: async (item) => (await kept.copiesOf(item)) ?? (await makeCopies(item.file)),
  findKnown: async (item, original) => (refusalMessage(item.file, maxBytes) ? null : findKnown(token, original, item.album)),
  onPrepared: (item) => {
    kept.keepCopies(item);
    showThumb(item);
  },
  onUnreadable: (item) => item.tile.classList.add("no-preview"),
  isOnline: () => navigator.onLine,
  onChange: () => pump(),
  atOnce,
});

function setState(item: Item, state: UploadState): void {
  showState(item, state);
  unsentSheet.refresh(item);
}

function connectionMoved(): void {
  lastProgressAt = Date.now();
  isConnectionLost = false;
}

function isSending(): boolean {
  return slots.inFlight() > 0;
}

const holdScreenAwake = createWakeLock(navigator, document);

function pump(): void {
  holdScreenAwake(unsent.some((i) => i.state !== "failed"));
  getNextReady();
  if (!isSending()) lastProgressAt = Date.now();
  if (!slots.canStart(uploadRoute()) || !navigator.onLine) return;
  const item = unsent.find((i) => i.state === "waiting" && isReady(i));
  if (!item) return;
  const slot = slots.take();
  setState(item, "uploading");
  const filesSent = () => {
    slot.filesSent();
    pump();
  };
  void upload(item, filesSent).then(() => {
    slot.done();
    pump();
  });
  pump();
}

async function upload(item: Item, filesSent: () => void): Promise<void> {
  const file = item.file;
  try {
    const refusal = refusalMessage(file, maxBytes);
    if (refusal) throw permanent(refusal, true);
    const prepared = item.prepared;
    if (item.prepareFailure === "file gone") throw permanent(fileGoneMessage(file));
    if (!prepared) throw item.prepareFailure === "no converter" ? connectionDropped() : permanent(cantOpenMessage(file), true);
    if (item.known) {
      finishUnsent(item, item.known);
      return;
    }
    const saved = await sendPhoto(token, { prepared, album: item.album, details: await readPhotoDetails(file) }, {
      activity: connectionMoved,
      progress: (pct) => showProgress(item, pct),
      filesSent,
      meter: slots.meter,
      measured: slots.measured,
    });
    finishUnsent(item, saved);
  } catch (caught) {
    handleFailure(item, caught as UploadError);
  }
}

function handleFailure(item: Item, err: UploadError): void {
  const refusal = { limited: Boolean(err.limited), full: Boolean(err.full), notStarted: Boolean(err.notStarted), refused: Boolean(err.permanent) };
  Object.assign(item, NOT_READY, refusal);
  if (err.noAnswer) isConnectionLost = true;
  const canRetry = !err.permanent && !err.limited && item.attempts < MAX_AUTO_RETRIES;
  if (canRetry) scheduleRetry(item);
  else giveUp(item, err.message, err.final);
  const held = heldBack(err, unsent);
  for (const other of held) {
    clearTimeout(other.timer);
    Object.assign(other, refusal, { isReported: true });
    stopTrying(other, err.message, false);
  }
  if (held.length > 0) showStatus();
}

function scheduleRetry(item: Item): void {
  const delay = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** item.attempts);
  item.attempts++;
  setState(item, "retrying");
  showProgress(item, 0);
  showStatus();
  item.timer = window.setTimeout(() => {
    setState(item, "waiting");
    pump();
  }, delay);
}

function giveUp(item: Item, reason: string, final: boolean | undefined): void {
  stopTrying(item, reason, final);
  showStatus();
}

function stopTrying(item: Item, reason: string, final: boolean | undefined): void {
  item.reason = reason;
  item.final = Boolean(final);
  setState(item, "failed");
  if (item.final) blocked++;
  else failed++;
  if (item.limited) {
    item.timer = window.setTimeout(() => {
      if (item.state === "failed") retryItems([item]);
    }, LIMIT_RETRY_MS);
  }
  if (!item.isReported) void reportFailure(token, item);
}

function dropUnsent(item: Item): void {
  clearTimeout(item.timer);
  unsent.splice(unsent.indexOf(item), 1);
  kept.forget(item);
  if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
  unsentSheet.closeFor(item);
}

function finishUnsent(item: Item, saved: Saved): void {
  finished++;
  setState(item, "sent");
  showProgress(item, 100);
  const preview = handOverThumb(item);
  dropUnsent(item);
  folders.photoDone(item.file, saved.id);
  document.dispatchEvent(new CustomEvent("photo-uploaded", { detail: { id: saved.id, tile: item.tile, preview, stillSending: total - finished - failed - blocked } }));
  showStatus();
}

function retryItems(items: Item[]): void {
  for (const item of items) {
    clearTimeout(item.timer);
    failed--;
    item.attempts = 0;
    showProgress(item, 0);
    setState(item, "waiting");
  }
  if (items.length > 0) showStatus();
  pump();
}

// The browser can forget the guest's name before the phone lets go of their photos, and the server takes none without one.
function asksForName(): boolean {
  return !document.dispatchEvent(new Event("photos-need-name", { cancelable: true }));
}

function holdForName(item: Item): void {
  Object.assign(item, { needsName: true, refused: true, isReported: true });
  giveUp(item, "Enter your name first.", false);
}

document.addEventListener("guest-named", () => {
  for (const item of unsent.filter((i) => i.needsName)) {
    item.needsName = false;
    retryByHand(item);
  }
});

function retryByHand(item: Item): void {
  if (item.needsName) {
    asksForName();
    return;
  }
  item.isReported = false;
  retryItems([item]);
}

const unsentSheet = createUnsentSheet<Item>({
  onRetry: retryByHand,
  onRemove: (item) => {
    if (item.final) blocked--;
    else failed--;
    total--;
    dropUnsent(item);
    if (item.isInKeptFolder) folders.photoDone(item.file, "");
    item.tile.remove();
    document.dispatchEvent(new Event("unsent-removed"));
    showStatus();
  },
});

function retryNow(): void {
  for (const item of unsent.filter((i) => i.prepareFailure === "no converter")) item.prepareFailure = null;
  for (const item of unsent.filter((i) => i.state === "retrying")) {
    clearTimeout(item.timer);
    setState(item, "waiting");
  }
  retryItems(unsent.filter(startsAgain));
}
window.addEventListener("online", () => {
  isConnectionLost = false;
  retryNow();
  if (unsent.length) showStatus();
});
window.addEventListener("offline", () => {
  if (unsent.length) showStatus();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") retryNow();
});

function addToQueue(files: File[], options: AddOptions): void {
  if (finished === total) {
    total = 0;
    finished = 0;
    failed = 0;
    blocked = 0;
    uploadedEarlier = 0;
  }
  total += options.uploadedEarlier;
  finished += options.uploadedEarlier;
  uploadedEarlier += options.uploadedEarlier;
  for (const file of newFiles(files, unsent.map((i) => i.file))) {
    const item = addUnsent({ file, album: options.album, id: undefined, isInKeptFolder: options.isInKeptFolder });
    if (!item.isInKeptFolder) kept.keep(item);
  }
  showStatus();
  pump();
}

const folders = setUpFolderUploads({ token, add: addToQueue, hasLostName: asksForName });

function addPicked(files: File[], album: string): void {
  const add = (fresh: File[]) => addToQueue(fresh, { album, isInKeptFolder: false, uploadedEarlier: files.length - fresh.length });
  if (files.some(folders.isSent)) void folders.notUploaded(files, album).then(add);
  else add(files);
}

setUpPickFiles({ pick, hasReducedMotion: () => reducedMotion.matches, waitingFiles: () => unsent.map((i) => i.file), add: addPicked });

async function restoreUnsent(): Promise<void> {
  const mine = await kept.readKept();
  if (!mine.length) return;
  const isNameLost = asksForName();
  for (const entry of mine) {
    const item = addUnsent({ ...entry, isInKeptFolder: false });
    if (entry.prepared) item.prepared = entry.prepared;
    showThumb(item);
    if (isNameLost) holdForName(item);
    else setState(item, "waiting");
  }
  showStatus();
  pump();
}

void restoreUnsent();

setInterval(() => {
  if (isSending()) showStatus();
}, 1000);
