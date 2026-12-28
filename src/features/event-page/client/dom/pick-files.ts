import { byId } from "../../../../client/dom/find";
import { showToast } from "../../../../client/dom/toast";
import { LOW_BATTERY_MESSAGE, readBattery, shouldWarnLowBattery } from "../_battery";
import { createStorageKeeper } from "../_keep-storage";
import { newFiles } from "../_picked-files";
import { keepPhotos } from "./folder-files";

const FLASH_MS = 120;

type PickHost = {
  pick: HTMLInputElement;
  hasReducedMotion(): boolean;
  waitingFiles(): File[];
  add(files: File[], album: string): void;
};

export async function warnIfBatteryLow(fileCount: number): Promise<void> {
  const battery = await readBattery(navigator);
  if (shouldWarnLowBattery(battery, fileCount)) showToast(LOW_BATTERY_MESSAGE);
}

// Hands the queue each batch the guest picks, without files it already has, and flashes like a camera.
export function setUpPickFiles({ pick, hasReducedMotion, waitingFiles, add }: PickHost): void {
  const flash = byId("flash");
  const keepStorage = createStorageKeeper(navigator.storage);
  pick.addEventListener("change", () => {
    const picked = [...(pick.files ?? [])];
    const isFolder = picked.some((file) => file.webkitRelativePath !== "");
    const files = newFiles(isFolder ? keepPhotos(picked) : picked, waitingFiles());
    if (files.length && !hasReducedMotion()) {
      flash.classList.add("on");
      setTimeout(() => flash.classList.remove("on"), FLASH_MS);
    }
    void warnIfBatteryLow(files.length);
    if (files.length) keepStorage();
    add(files, document.body.dataset.uploadAlbum ?? "");
    pick.value = "";
  });
}
