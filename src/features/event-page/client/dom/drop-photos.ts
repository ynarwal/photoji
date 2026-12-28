import { hideToast, showError } from "../../../../client/dom/toast";
import { addsPastedPhotos, dragAction } from "../_drop-photos";
import { CANT_READ_FOLDER, filesUnder, keepPhotos } from "./folder-files";
import { droppedHandles, isFolderHandle } from "./folder-handle";

type DropHost = {
  shutter: HTMLElement;
  hint: HTMLElement;
  addPhotos(files: File[]): void;
  addFolder(handle: FileSystemDirectoryHandle): void;
};

// Dropping or pasting photos anywhere on the page adds them, wherever the Add photos button would.
export function setUpDropPhotos({ shutter, hint, addPhotos, addFolder }: DropHost): void {
  let startedHere = false;

  function canAdd(): boolean {
    return !shutter.hidden && document.querySelector("dialog[open]") === null;
  }

  function actionFor(e: DragEvent): "add" | "block" | "ignore" {
    return dragAction({ types: e.dataTransfer?.types ?? [], startedHere, canAdd: canAdd() });
  }

  // A folder the browser gives a handle for carries on after the page is closed. Elsewhere its files are read out one by one.
  async function addDropped(entries: FileSystemEntry[], dropped: Promise<FileSystemHandle | null>[]): Promise<void> {
    const folders = (await Promise.all(dropped)).filter(isFolderHandle);
    const hasEveryFolder = folders.length === entries.filter((entry) => entry.isDirectory).length;
    if (hasEveryFolder) for (const folder of folders) addFolder(folder);
    const rest = hasEveryFolder ? entries.filter((entry) => !entry.isDirectory) : entries;
    if (rest.length > 0) await addFiles(rest);
  }

  async function addFiles(entries: FileSystemEntry[]): Promise<void> {
    let files: File[];
    try {
      files = await filesUnder(entries);
    } catch (error) {
      console.warn("a dropped folder couldn’t be read", error);
      showError(CANT_READ_FOLDER);
      return;
    }
    hideToast(CANT_READ_FOLDER);
    const photos = keepPhotos(files);
    if (photos.length > 0) addPhotos(photos);
  }

  document.addEventListener("dragstart", () => {
    startedHere = true;
  });
  document.addEventListener("dragend", () => {
    startedHere = false;
  });
  document.addEventListener("dragover", (e) => {
    const action = actionFor(e);
    hint.hidden = action !== "add";
    if (action === "ignore" || !e.dataTransfer) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = action === "add" ? "copy" : "none";
  });
  document.addEventListener("dragleave", (e) => {
    const hasLeftPage = e.relatedTarget === null;
    if (hasLeftPage) hint.hidden = true;
  });
  document.addEventListener("drop", (e) => {
    const action = actionFor(e);
    hint.hidden = true;
    if (action === "ignore") return;
    e.preventDefault();
    if (action !== "add" || !e.dataTransfer) return;
    const files = [...e.dataTransfer.files];
    const entries = [...e.dataTransfer.items].map((item) => item.webkitGetAsEntry()).filter((entry) => entry !== null);
    const hasFolder = entries.some((entry) => entry.isDirectory);
    if (hasFolder) void addDropped(entries, droppedHandles(e.dataTransfer.items));
    else if (files.length > 0) addPhotos(files);
  });
  document.addEventListener("paste", (e) => {
    const files = [...(e.clipboardData?.files ?? [])];
    const isInField = e.target instanceof Element && e.target.closest("input, textarea, [contenteditable]") !== null;
    if (!addsPastedPhotos({ fileCount: files.length, isInField, canAdd: canAdd() })) return;
    e.preventDefault();
    addPhotos(files);
  });
}
