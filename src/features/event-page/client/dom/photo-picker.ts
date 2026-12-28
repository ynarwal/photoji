import { setUpDropPhotos } from "./drop-photos";
import { nameSubmitLabel } from "../_name-sheet";

export type PhotoSource = "camera" | "gallery" | "folder";

type PhotoPickerParts = {
  pick: HTMLInputElement;
  shutter: HTMLElement;
  camera: HTMLElement;
  folder: HTMLElement | null;
  dropHint: HTMLElement;
  albumSheet: HTMLDialogElement | null;
  hasName(): boolean;
  askName(then: () => void, opener: HTMLElement, submitLabel: string): void;
  uploadAlbum(): string;
  setUploadAlbum(album: string): void;
};

export type PhotoPicker = {
  uploadButton(): HTMLElement;
};

export function setUpPhotoPicker(parts: PhotoPickerParts): PhotoPicker {
  const { pick, shutter, camera, folder, albumSheet } = parts;
  let uploadSource: PhotoSource = "gallery";

  function uploadButton(): HTMLElement {
    if (uploadSource === "folder" && folder) return folder;
    return uploadSource === "camera" ? camera : shutter;
  }

  function openPicker(source: PhotoSource): void {
    if (source === "camera") pick.setAttribute("capture", "environment");
    else pick.removeAttribute("capture");
    pick.multiple = source !== "camera";
    pick.webkitdirectory = source === "folder";
    pick.click();
  }

  function startUpload(source: PhotoSource): void {
    uploadSource = source;
    if (parts.hasName()) {
      openPicker(source);
      return;
    }
    parts.askName(() => openPicker(source), uploadButton(), nameSubmitLabel("open-photo-picker"));
  }

  // Hands photos to the upload queue as if they were picked.
  function pickFiles(files: File[]): void {
    const picked = new DataTransfer();
    for (const file of files) picked.items.add(file);
    pick.files = picked.files;
    pick.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function addPhotos(files: File[]): void {
    uploadSource = "gallery";
    if (parts.hasName()) {
      pickFiles(files);
      return;
    }
    parts.askName(() => pickFiles(files), uploadButton(), nameSubmitLabel("carry-on"));
  }

  function chooseAlbumThenUpload(source: PhotoSource): void {
    uploadSource = source;
    const albumChoices = albumSheet ? [...albumSheet.querySelectorAll("input")] : [];
    if (parts.hasName() && albumSheet && albumChoices.length > 1) {
      for (const r of albumChoices) r.checked = r.value === parts.uploadAlbum();
      albumSheet.showModal();
      return;
    }
    startUpload(source);
  }

  setUpDropPhotos({ shutter, hint: parts.dropHint, addPhotos });
  shutter.addEventListener("click", () => chooseAlbumThenUpload("gallery"));
  camera.addEventListener("click", () => chooseAlbumThenUpload("camera"));
  folder?.addEventListener("click", () => chooseAlbumThenUpload("folder"));
  if (albumSheet) {
    albumSheet.querySelector("#album-go")?.addEventListener("click", () => {
      const checked = albumSheet.querySelector<HTMLInputElement>("input:checked");
      if (checked) parts.setUploadAlbum(checked.value);
      albumSheet.close();
      openPicker(uploadSource);
    });
    albumSheet.querySelector("#album-cancel")?.addEventListener("click", () => albumSheet.close());
  }

  return { uploadButton };
}
