import { LockedError, photoAnswer } from "../_photo-answer";
import type { NoCopy } from "../_share-turns";
import { fetchOriginal } from "./fetch-original";

export type Copy = { response: Response; isSmaller: boolean };
export type Wanted = "original" | "display" | "original-only";

// "original" settles for the display copy while the full size is still on its way, and "original-only" doesn't.
export async function fetchCopy(photoUrl: string, wanted: Wanted, init?: RequestInit): Promise<Copy | NoCopy> {
  const response = await (wanted === "display" ? fetch(`${photoUrl}/display`, init) : fetchOriginal(`${photoUrl}/original`, init));
  const answer = photoAnswer({ status: response.status, contentType: response.headers.get("content-type") ?? "" });
  if (answer === "photo") return { response, isSmaller: false };
  await response.body?.cancel();
  if (answer === "missing") return "missing";
  if (answer === "locked") throw new LockedError("The event asked for its password.");
  const isArriving = answer === "arriving" && wanted !== "display";
  if (isArriving && wanted === "original-only") return "arriving";
  if (!isArriving) throw new Error(`A photo answered ${response.status}.`);
  const smaller = await fetchCopy(photoUrl, "display", init);
  return typeof smaller === "string" ? smaller : { ...smaller, isSmaller: true };
}
