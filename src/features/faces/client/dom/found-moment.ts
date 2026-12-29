// From the selfie to the guest's own photos. The selfie stays on screen until the first photo is ready or the phone starts looking through photos itself.

import { isTabOpen } from "./found-tab";
import { drawLoopWhenFound, focusTitle } from "./found-view";
import { closeSelfieSheet, isSelfieSheetOpen } from "./selfie-sheet";

const wantsStill = matchMedia("(prefers-reduced-motion: reduce)");

let isHeld = false;

export function holdSelfie(): void {
  isHeld = true;
}

export function letSelfieGo(): void {
  isHeld = false;
}

export function isSelfieHeld(): boolean {
  return isHeld;
}

function showTab(): void {
  closeSelfieSheet();
  if (isTabOpen()) focusTitle();
}

// The loop moves from the selfie to the heading where the browser can do that. The photos are already in place under it.
export function leaveSelfie(): void {
  if (!isHeld) return;
  isHeld = false;
  drawLoopWhenFound();
  const canMove = isSelfieSheetOpen() && "startViewTransition" in document && !wantsStill.matches;
  if (!canMove) return showTab();
  document.startViewTransition(showTab).ready.catch(() => {});
}
