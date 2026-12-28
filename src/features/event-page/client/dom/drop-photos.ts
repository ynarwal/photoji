import { hideToast, showError } from "../../../../client/dom/toast";
import { addsPastedPhotos, dragAction } from "../_drop-photos";
import { filesUnder, keepPhotos } from "./folder-files";

type DropHost = {
  shutter: HTMLElement;
  hint: HTMLElement;
  addPhotos(files: File[]): void;
};

const CANT_READ_FOLDER = "Couldn’t read that folder. Open it and drop the photos inside instead.";

// Dropping or pasting photos anywhere on the page adds them, wherever the Add photos button would.
export function setUpDropPhotos({ shutter, hint, addPhotos }: DropHost): void {
  let startedHere = false;

  function canAdd(): boolean {
    return !shutter.hidden && document.querySelector("dialog[open]") === null;
  }

  function actionFor(e: DragEvent): "add" | "block" | "ignore" {
    return dragAction({ types: e.dataTransfer?.types ?? [], startedHere, canAdd: canAdd() });
  }

  async function addFolders(entries: FileSystemEntry[]): Promise<void> {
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
    if (hasFolder) void addFolders(entries);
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
