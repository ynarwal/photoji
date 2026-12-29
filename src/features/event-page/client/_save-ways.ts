import { isIphoneOrIpad, type Device } from "../../../client/_device";
import { MOST_SHARED } from "../../../client/_share-selection";
import { SAVE_TO_PHOTOS_HINT } from "../../../client/_share-turns";

export type SavingDevice = Device & { isSample: boolean; isTouchFirst: boolean; canShareFiles: boolean; canWriteFolder: boolean };
export type SaveWays = { main: "folder" | "turns" | "zip"; hasTurns: boolean };

const MOST_PATIENT_TURNS = 10;

// The sample event makes its zip in the page, visitor's own photos included, so the zip is all it offers.
export function saveWays(device: SavingDevice): SaveWays {
  const { canShareFiles, canWriteFolder, isSample, isTouchFirst } = device;
  if (isSample) return { main: "zip", hasTurns: false };
  if (isIphoneOrIpad(device) && canShareFiles) return { main: "turns", hasTurns: true };
  if (canWriteFolder) return { main: "folder", hasTurns: false };
  return { main: "zip", hasTurns: canShareFiles && isTouchFirst };
}

// An iPhone's Home Screen app has no way back from a photo opened in its place, so it never gets "photo".
export function pickedDownload(device: SavingDevice, count: number): "photo" | "sheet" | "zip" {
  const { main, hasTurns } = saveWays(device);
  if (count === 1 && !device.isSample && !isIphoneOrIpad(device)) return "photo";
  return main === "zip" && !hasTurns ? "zip" : "sheet";
}

export function turnsHint(device: SavingDevice, count: number): string {
  const turns = Math.ceil(count / MOST_SHARED);
  const all = count.toLocaleString("en");
  if (!isIphoneOrIpad(device)) return turns > 1 ? `Sharing all ${all} takes ${turns} turns, ${MOST_SHARED} at a time.` : "";
  if (turns <= 1) return SAVE_TO_PHOTOS_HINT;
  const isTooMany = turns > MOST_PATIENT_TURNS;
  const zipWords = isTooMany ? ", so the zip is quicker. It goes to the Files app." : ". A zip has them all in one go, in the Files app.";
  return `${SAVE_TO_PHOTOS_HINT} All ${all} take ${turns.toLocaleString("en")} turns, ${MOST_SHARED} at a time${zipWords}`;
}
