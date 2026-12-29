import { byId } from "../../../../client/dom/find";
import { foundTitle, newPhotosText, uncheckedText, type Looking } from "../_photos-im-in";
import { emptyGrid, isGridEmpty, shownPhotos } from "./found-grid";
import { showKeep } from "./keep-found";

const STOPPED = "The search stopped. Check your signal, then tap Photos I’m in to carry on.";

const start = byId("found-start");
const results = byId("found-results");
const here = byId("found-here");
const title = byId("found-title");
const newPhotos = byId("found-new");
const progress = byId("found-progress");
const bar = byId("found-bar", HTMLProgressElement);
const announcement = byId("found-announce");
const slow = byId("found-slow");
const none = byId("found-none");
const noneWhy = byId("found-none-why");

export function showResults(): void {
  none.hidden = true;
  start.hidden = true;
  results.hidden = false;
}

export function areResultsShown(): boolean {
  return !results.hidden;
}

export function showStart(): void {
  emptyGrid();
  showProgress("");
  newPhotos.hidden = true;
  slow.hidden = true;
  none.hidden = true;
  results.hidden = true;
  start.hidden = false;
}

export function focusStart(): void {
  start.querySelector("h2")?.focus({ preventScroll: true });
}

export function hideStart(): void {
  start.hidden = true;
}

export function startOver(): void {
  emptyGrid();
  here.classList.remove("draws");
  newPhotos.hidden = true;
  showProgress("Finding this event’s photos…");
  showResults();
}

export function focusTitle(): void {
  scrollTo(0, 0);
  title.focus({ preventScroll: true });
}

export function drawLoopWhenFound(): void {
  here.classList.toggle("draws", isGridEmpty());
}

export function showFound(looking: Looking): void {
  here.hidden = isGridEmpty();
  title.textContent = foundTitle(shownPhotos().length, looking);
  showKeep(looking === "checking");
}

export function showProgress(words: string, checked = 0, total = 0): void {
  progress.textContent = words;
  bar.hidden = checked >= total;
  bar.max = Math.max(total, 1);
  bar.value = checked;
}

export function announce(words: string): void {
  announcement.textContent = words;
}

export function showSlow(reason: string | null): void {
  slow.textContent = reason;
  slow.hidden = reason === null;
}

export function showStopped(error: unknown): void {
  console.error("The face check stopped", error);
  showFound("unfinished");
  showProgress(STOPPED);
  announce(STOPPED);
}

export function showOutcome({ total, missed, added }: { total: number; missed: number; added: ReadonlySet<string> }): void {
  slow.hidden = true;
  showFound(missed > 0 ? "unfinished" : "done");
  if (missed > 0) showProgress(uncheckedText(missed));
  none.hidden = missed > 0 || !isGridEmpty();
  noneWhy.hidden = total === 0;
  newPhotos.textContent = newPhotosText(shownPhotos().filter(({ id }) => added.has(id)).length);
  newPhotos.hidden = newPhotos.textContent === "";
  const problem = missed > 0 || total === 0 ? progress.textContent : "";
  announce([newPhotos.textContent, title.textContent, problem].filter(Boolean).join(". "));
}
