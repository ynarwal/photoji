import { byId } from "../../../../client/dom/find";
import { hideToast, showError, showNotice } from "../../../../client/dom/toast";
import { cantReachWords, goneWords, keysLeft, leftWords, photosToCarryOn, withoutUploaded } from "../_folder-job";
import { createStorageKeeper } from "../_keep-storage";
import { fileKey } from "../_picked-files";
import { withinTime } from "../_within-time";
import { CANT_READ_FOLDER, keepPhotos } from "./folder-files";
import { askToReadFolder, filesInFolder, mayReadFolder } from "./folder-handle";
import { createFolderStore, type Folder } from "./folder-store";
import { fetchListing } from "./live-check";
import { warnIfBatteryLow } from "./pick-files";

const SAVE_LIMIT_MS = 3000;

export type AddOptions = { album: string; isInKeptFolder: boolean; uploadedEarlier: number };
type Queue = {
  token: string;
  add(files: File[], options: AddOptions): void;
  hasLostName(): boolean;
};

// Another tab may be uploading the folder already. Whichever page has it keeps it until the page closes.
function claim({ id }: Folder): Promise<boolean> {
  return new Promise((resolve) => {
    void navigator.locks.request(`photoji-folder-${id}`, { ifAvailable: true }, (lock) => {
      resolve(lock !== null);
      return lock ? new Promise<void>(() => {}) : undefined;
    });
  });
}

// Folders whose uploads carry on after the page is closed. The browser keeps a link to the folder and a list of what was sent, never the photos.
export function setUpFolderUploads({ token, add, hasLostName }: Queue) {
  const store = createFolderStore(token);
  const sent = new Map<string, string>();
  const uploading: { folder: Folder; left: Set<string> }[] = [];
  const offers: Folder[] = [];
  const keepStorage = createStorageKeeper(navigator.storage);
  const card = byId("carry-on");
  const words = byId("carry-on-words");
  const go = byId("carry-on-go", HTMLButtonElement);
  const drop = byId("carry-on-drop", HTMLButtonElement);

  function showOffer(message?: string): void {
    const folder = offers[0];
    card.hidden = folder === undefined;
    if (folder) words.textContent = message ?? leftWords({ name: folder.name, left: keysLeft(folder, sent).length });
  }

  function endOffer(folder: Folder): void {
    const at = offers.indexOf(folder);
    if (at >= 0) offers.splice(at, 1);
    showOffer();
  }

  async function forgetSameFolder(handle: FileSystemDirectoryHandle): Promise<void> {
    for (const folder of [...offers, ...uploading.map((one) => one.folder)]) {
      const isSame = await folder.handle.isSameEntry(handle).catch(() => false);
      if (!isSame) continue;
      endOffer(folder);
      void store.forgetFolder(folder.id);
    }
  }

  async function addFolder(handle: FileSystemDirectoryHandle, album: string): Promise<void> {
    const photos = await filesInFolder(handle).then(keepPhotos).catch((error: unknown) => {
      console.warn("a folder couldn’t be read", error);
      showError(CANT_READ_FOLDER);
      return [];
    });
    if (photos.length === 0) return;
    hideToast(CANT_READ_FOLDER);
    keepStorage();
    void warnIfBatteryLow(photos.length);
    await forgetSameFolder(handle);
    const fresh = await notUploaded(photos, album);
    const folder: Folder = { id: crypto.randomUUID(), token, handle, name: handle.name, album, keys: photos.map(fileKey) };
    const isInKeptFolder = fresh.length > 0 && (await withinTime(store.saveFolder(folder), SAVE_LIMIT_MS, "no answer").catch(() => false));
    if (isInKeptFolder) {
      void claim(folder);
      uploading.push({ folder, left: new Set(fresh.map(fileKey)) });
    }
    add(fresh, { album, isInKeptFolder, uploadedEarlier: photos.length - fresh.length });
  }

  async function carryOn(folder: Folder): Promise<void> {
    const inFolder = await filesInFolder(folder.handle);
    const left = keysLeft(folder, sent);
    const { photos, gone } = photosToCarryOn(left, inFolder);
    if (gone.size > 0) {
      showNotice(goneWords({ name: folder.name, gone: gone.size }));
      void store.saveFolder({ ...folder, keys: folder.keys.filter((key) => !gone.has(key)) });
    }
    uploading.push({ folder, left: new Set(photos.map(fileKey)) });
    if (photos.length === 0) void store.forgetFolder(folder.id);
    else add(photos, { album: folder.album, isInKeptFolder: true, uploadedEarlier: folder.keys.length - left.length });
  }

  go.addEventListener("click", async () => {
    const folder = offers[0];
    if (!folder || hasLostName()) return;
    go.disabled = true;
    try {
      if (!(await askToReadFolder(folder.handle))) return;
      await carryOn(folder);
      endOffer(folder);
    } catch (error) {
      console.warn("a folder couldn’t be opened again", error);
      showOffer(cantReachWords(folder.name));
    } finally {
      go.disabled = false;
    }
  });

  drop.addEventListener("click", () => {
    const folder = offers[0];
    if (!folder) return;
    void store.forgetFolder(folder.id);
    endOffer(folder);
  });

  async function offerWhatIsLeft(): Promise<void> {
    for (const [key, photoId] of await store.readSent()) sent.set(key, photoId);
    for (const folder of await store.readFolders()) {
      if (keysLeft(folder, sent).length === 0) {
        void store.forgetFolder(folder.id);
        continue;
      }
      if (!(await claim(folder))) continue;
      const isCarryingOn = (await mayReadFolder(folder.handle)) && (await carryOn(folder).then(() => true, () => false));
      if (!isCarryingOn) offers.push(folder);
    }
    showOffer();
  }

  function isSent(file: File): boolean {
    return sent.has(fileKey(file));
  }

  // The photos of a batch that still have to be sent. One the host has since deleted from the event is sent again.
  async function notUploaded(files: File[], album: string): Promise<File[]> {
    if (!files.some(isSent)) return files;
    const listing = await fetchListing(token, "");
    if (!listing) return files;
    const fresh = withoutUploaded(files, { sent, inEvent: listing.photos, album });
    for (const file of fresh.filter(isSent)) {
      sent.delete(fileKey(file));
      void store.forgetSent(fileKey(file));
    }
    return fresh;
  }

  // Sent, or taken out of the queue, which leaves no photo id.
  function photoDone(file: File, photoId: string): void {
    const key = fileKey(file);
    sent.set(key, photoId);
    void store.rememberSent(key, photoId);
    for (const { folder, left } of uploading) {
      if (left.delete(key) && left.size === 0) void store.forgetFolder(folder.id);
    }
  }

  function addPicked(files: File[], album: string): void {
    const addFresh = (fresh: File[]) => add(fresh, { album, isInKeptFolder: false, uploadedEarlier: files.length - fresh.length });
    if (files.some(isSent)) void notUploaded(files, album).then(addFresh);
    else addFresh(files);
  }

  document.addEventListener("folder-picked", ({ detail }) => void addFolder(detail.handle, detail.album));
  void offerWhatIsLeft();

  return { addPicked, photoDone };
}
