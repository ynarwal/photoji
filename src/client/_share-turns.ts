import { EXTENSIONS } from "../core/photos";
import { MOST_SHARED } from "./_share-selection";

export const SAVE_TO_PHOTOS_HINT = "In the sheet that opens, choose Save Images to put them in Photos.";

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

export function sharedName(saveName: string, contentType: string): string {
  const extension = EXTENSIONS[contentType];
  return extension ? saveName.replace(/\.[^.]*$/, `.${extension}`) : saveName;
}

export type NoCopy = "missing" | "arriving";
export type LeftOut = { smaller?: number; missing?: number; arriving?: number; waiting?: number };

export function countLeftOut(copies: readonly ({ isSmaller: boolean } | NoCopy)[]): LeftOut {
  return {
    smaller: copies.filter((copy) => typeof copy !== "string" && copy.isSmaller).length,
    missing: copies.filter((copy) => copy === "missing").length,
    arriving: copies.filter((copy) => copy === "arriving").length,
  };
}

const were = (count: number) => (count === 1 ? "1 photo was" : `${count} photos were`);

export function leftOutText({ smaller = 0, missing = 0, arriving = 0, waiting = 0 }: LeftOut): string {
  const smallerWords = smaller === 1 ? "1 photo is a smaller copy, because its full size hasn’t arrived yet." : `${smaller} photos are smaller copies, because their full sizes haven’t arrived yet.`;
  const missingWords = `${were(missing)} left out, because the event no longer has ${missing === 1 ? "it" : "them"}.`;
  const arrivingWords = `${were(arriving)} left out, because the full size hasn’t arrived yet. Try again later to get ${arriving === 1 ? "it" : "them"}.`;
  const waitingWords = `${were(waiting)} left out, because the host hasn’t approved ${waiting === 1 ? "it" : "them"} yet.`;
  return [smaller > 0 ? smallerWords : "", missing > 0 ? missingWords : "", arriving > 0 ? arrivingWords : "", waiting > 0 ? waitingWords : ""].filter(Boolean).join(" ");
}
