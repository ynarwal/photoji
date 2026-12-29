import { leftOutText } from "../../../../client/_share-turns";
import { refocusAfterBusy, whileBusy } from "../../../../client/dom/busy";
import { createShareTurns, type KeptPhoto } from "../../../../client/dom/share-turns";
import { hideToast, showError, showToast } from "../../../../client/dom/toast";
import { fileNames, savedWords, saveToFolder, savingLabel } from "../_save-folder";
import { areTurnsFirst, turnsHint, type SaveWays, type SavingDevice } from "../_save-ways";
import { createWakeLock } from "../_wake-lock";
import { everyPhoto, pickedPhotos } from "./photos-to-save";
import { folderWork, pickFolderToFill } from "./save-folder";

const SAVE_TO_FOLDER = "Save to a folder";
const FOLDER_HINT = "Choose or make a folder, and each photo is saved in it as its own file, at full size.";
const SAVING_HINT = "You can close this and keep looking, but keep the page open until it’s done.";
const LISTING = "Getting the list of photos";
const CANT_LIST = "Couldn’t get the list of photos. Check your signal and try again, or download the zip.";
const CANT_SHARE = "Couldn’t share the photos. Try again, or download the zip.";
const CANT_USE_FOLDER = "The browser didn’t let this page save to a folder. Try another folder, or download the zip.";
const NO_FOLDER = "No folder was chosen, so nothing was saved.";

type Place = { sheet: HTMLDialogElement; token: string; device: SavingDevice; ways: SaveWays; zipLink: HTMLAnchorElement; hint: HTMLElement };
export type SaveButtons = {
  explain(count: number): void;
  offer(picked: string[] | null): void;
  isSaving(): boolean;
};

function newButton(id: string, words: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.id = id;
  button.textContent = words;
  return button;
}

export function addSaveButtons(place: Place): SaveButtons {
  const { ways, zipLink } = place;
  if (ways.main !== "zip") zipLink.textContent = "Download a zip";
  if (ways.main === "folder") return addFolderButton(place);
  if (ways.hasTurns) return addTurnsButton(place);
  return { explain() {}, offer() {}, isSaving: () => false };
}

function createList(token: string) {
  let picked: string[] | null = null;
  let listed: Promise<KeptPhoto[]> | null = null;

  async function load(): Promise<KeptPhoto[]> {
    const { photos, waiting } = picked === null ? await everyPhoto(token) : pickedPhotos(picked);
    if (waiting > 0) showToast(leftOutText({ waiting }));
    return photos;
  }

  return {
    choose(ids: string[] | null): void {
      picked = ids;
      listed = null;
    },
    photos(): Promise<KeptPhoto[]> {
      if (listed) return listed;
      const listing = load();
      listed = listing;
      listing.catch(() => {
        if (listed === listing) listed = null;
      });
      return listing;
    },
  };
}

function addTurnsButton({ token, device, ways, zipLink, hint }: Place): SaveButtons {
  const isMain = ways.main === "turns";
  const verb = isMain ? "Save or share" : "Share";
  const list = createList(token);
  const button = newButton("save-turns", verb);
  button.classList.add("secondary");
  zipLink.after(button);
  const turns = createShareTurns({ button, verb, wanted: "original-only", cantShare: CANT_SHARE, photoUrl: ({ id }) => `/e/${token}/photos/${id}`, photos: list.photos });

  let isForEvery = false;
  let latestListing = 0;

  function putFirst(isTurnsFirst: boolean): void {
    const isAlreadyFirst = button.nextElementSibling === zipLink;
    if (isTurnsFirst === isAlreadyFirst) return;
    zipLink[isTurnsFirst ? "before" : "after"](button);
    button.classList.toggle("secondary", !isTurnsFirst);
    zipLink.classList.toggle("secondary", isTurnsFirst);
  }

  async function prepare(): Promise<void> {
    const listing = ++latestListing;
    button.disabled = true;
    button.textContent = LISTING;
    const photos = await list.photos().catch((error: unknown) => {
      console.warn("The photos couldn't be listed", error);
      return null;
    });
    if (listing !== latestListing) return;
    button.disabled = false;
    button.textContent = verb;
    if (photos === null) return showError(CANT_LIST);
    hideToast(CANT_LIST);
    if (photos.length === 0) button.disabled = true;
    else turns.label(photos);
  }

  return {
    explain(count) {
      putFirst(areTurnsFirst(device, count));
      hint.textContent = turnsHint(device, count);
      hint.hidden = hint.textContent === "";
    },
    offer(picked) {
      const isCarryingOn = isForEvery && picked === null;
      isForEvery = picked === null;
      list.choose(picked);
      if (!isCarryingOn) turns.startAgain();
      void prepare();
    },
    isSaving: () => button.hasAttribute("aria-busy"),
  };
}

function addFolderButton({ sheet, token, zipLink, hint }: Place): SaveButtons {
  const list = createList(token);
  const holdAwake = createWakeLock(navigator, document);
  const saveButton = newButton("save-folder", SAVE_TO_FOLDER);
  const stopButton = newButton("save-stop", "Stop");
  stopButton.classList.add("secondary");
  stopButton.hidden = true;
  zipLink.before(saveButton, stopButton);
  zipLink.classList.add("secondary");
  hint.textContent = FOLDER_HINT;
  hint.hidden = false;
  let stop: AbortController | null = null;

  const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();

  function showSaving(running: AbortController | null): void {
    stop = running;
    stopButton.hidden = running === null;
    hint.textContent = running ? SAVING_HINT : FOLDER_HINT;
    holdAwake(running !== null);
    if (running) addEventListener("beforeunload", warnBeforeLeaving);
    else removeEventListener("beforeunload", warnBeforeLeaving);
  }

  async function fill(folder: FileSystemDirectoryHandle, running: AbortController): Promise<void> {
    saveButton.textContent = LISTING;
    const photos = await list.photos().catch((error: unknown) => {
      console.warn("The photos couldn't be listed", error);
      return null;
    });
    if (photos === null) return showError(CANT_LIST);
    hideToast(CANT_LIST);
    if (photos.length === 0) return;
    const showProgress = (done: number) => {
      saveButton.textContent = savingLabel(done, photos.length);
    };
    showProgress(0);
    const result = await saveToFolder({
      photos: fileNames(photos),
      work: folderWork(folder, ({ id }) => `/e/${token}/photos/${id}`),
      stop: running,
      onProgress: showProgress,
      onTrouble: (error) => console.warn("Saving to the folder stopped", error),
    });
    if (result.ending === "done") sheet.close();
    const say = result.ending === "done" || result.ending === "stopped" ? showToast : showError;
    say(savedWords(result));
  }

  // The browser opens the folder picker only straight after a tap, so nothing may be awaited before it.
  saveButton.addEventListener("click", async () => {
    const folder = await pickFolderToFill().catch((error: unknown) => {
      console.warn("The folder picker didn't open", error);
      showError(CANT_USE_FOLDER);
      return undefined;
    });
    if (folder === null) showToast(NO_FOLDER);
    if (!folder || stop) return;
    hideToast(CANT_USE_FOLDER);
    const running = new AbortController();
    showSaving(running);
    stopButton.focus();
    await whileBusy(saveButton, () => fill(folder, running));
    const hadFocus = document.activeElement === stopButton;
    showSaving(null);
    saveButton.textContent = SAVE_TO_FOLDER;
    if (hadFocus) saveButton.focus();
    refocusAfterBusy(saveButton);
  });
  stopButton.addEventListener("click", () => stop?.abort());

  return {
    explain() {},
    offer: list.choose,
    isSaving: () => stop !== null,
  };
}
