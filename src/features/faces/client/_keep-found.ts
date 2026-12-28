import { MOST_SHARED } from "../../../client/_share-selection";
import { EXTENSIONS } from "../../../core/photos";

export type Device = { userAgent: string; touchPoints: number; canShareFiles: boolean; isHomeScreenApp: boolean };
export type KeepWays = { main: "share" | "zip"; hasShare: boolean; hasZip: boolean; sharedCopy: "original" | "display"; hint: string };

const SAVE_TO_PHOTOS_HINT = "In the sheet that opens, choose Save Images to put them in Photos.";
const SHARE_HINT = "Share sends smaller copies, which are quicker. Download keeps the full size.";

function isIphoneOrIpad({ userAgent, touchPoints }: Device): boolean {
  const isIpadAskingForDesktopPages = /Macintosh/.test(userAgent) && touchPoints > 1;
  return /iPhone|iPad|iPod/.test(userAgent) || isIpadAskingForDesktopPages;
}

export function keepWays(device: Device): KeepWays {
  const { canShareFiles, isHomeScreenApp } = device;
  if (isIphoneOrIpad(device) && canShareFiles) return { main: "share", hasShare: true, hasZip: !isHomeScreenApp, sharedCopy: "original", hint: SAVE_TO_PHOTOS_HINT };
  return { main: "zip", hasShare: canShareFiles, hasZip: true, sharedCopy: "display", hint: canShareFiles ? SHARE_HINT : "" };
}

export type Turn = { ids: string[]; total: number; isFirst: boolean; isLast: boolean };

export function nextTurn(found: readonly string[], handedOver: ReadonlySet<string>): Turn {
  const waiting = found.filter((id) => !handedOver.has(id));
  const isFirst = waiting.length === 0 || waiting.length === found.length;
  const left = isFirst ? found : waiting;
  return { ids: left.slice(0, MOST_SHARED), total: found.length, isFirst, isLast: left.length <= MOST_SHARED };
}

export function shareTurnLabel(verb: string, { ids, total, isFirst, isLast }: Turn): string {
  const count = ids.length;
  if (total === 1) return `${verb} the photo`;
  if (isFirst) return isLast ? `${verb} all ${count}` : `${verb} ${count} of ${total}`;
  if (isLast) return count === 1 ? `${verb} the last one` : `${verb} the last ${count}`;
  return `${verb} the next ${count}`;
}

export function readyLabel(verb: string, count: number): string {
  return `Ready. ${verb} ${count === 1 ? "the photo" : count}`;
}

export function fetchingLabel(fetched: number, total: number): string {
  return `Getting ${fetched} of ${total}`;
}

const MOST_ZIPPED_HERE_BYTES = 300 * 1024 * 1024;
const USUAL_PHOTO_BYTES = 8 * 1024 * 1024;

export function fitsOnPhone(photos: number, firstBytes: number): boolean {
  const photoBytes = firstBytes > 0 ? firstBytes : USUAL_PHOTO_BYTES;
  return photos * photoBytes <= MOST_ZIPPED_HERE_BYTES;
}

export function sharedName(saveName: string, contentType: string): string {
  const extension = EXTENSIONS[contentType];
  return extension ? saveName.replace(/\.[^.]*$/, `.${extension}`) : saveName;
}

export function leftOutText({ smaller, missing }: { smaller: number; missing: number }): string {
  const smallerWords = smaller === 1 ? "1 photo is a smaller copy, because its full size hasn’t arrived yet." : `${smaller} photos are smaller copies, because their full sizes haven’t arrived yet.`;
  const missingWords = `${missing === 1 ? "1 photo was" : `${missing} photos were`} left out, because the event no longer has ${missing === 1 ? "it" : "them"}.`;
  return [smaller > 0 ? smallerWords : "", missing > 0 ? missingWords : ""].filter(Boolean).join(" ");
}
