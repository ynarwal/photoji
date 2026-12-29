import { isIphoneOrIpad, type Device } from "../../../client/_device";
import { SAVE_TO_PHOTOS_HINT } from "../../../client/_share-turns";

export type SharingDevice = Device & { canShareFiles: boolean; isHomeScreenApp: boolean };
export type KeepWays = { main: "share" | "zip"; hasShare: boolean; hasZip: boolean; sharedCopy: "original" | "display"; hint: string };

const SHARE_HINT = "Share sends smaller copies, which are quicker. Download keeps the full size.";

export function keepWays(device: SharingDevice): KeepWays {
  const { canShareFiles, isHomeScreenApp } = device;
  if (isIphoneOrIpad(device) && canShareFiles) return { main: "share", hasShare: true, hasZip: !isHomeScreenApp, sharedCopy: "original", hint: SAVE_TO_PHOTOS_HINT };
  return { main: "zip", hasShare: canShareFiles, hasZip: true, sharedCopy: "display", hint: canShareFiles ? SHARE_HINT : "" };
}

const MOST_ZIPPED_HERE_BYTES = 300 * 1024 * 1024;
const USUAL_PHOTO_BYTES = 8 * 1024 * 1024;

export function fitsOnPhone(photos: number, firstBytes: number): boolean {
  const photoBytes = firstBytes > 0 ? firstBytes : USUAL_PHOTO_BYTES;
  return photos * photoBytes <= MOST_ZIPPED_HERE_BYTES;
}
