import { mapFewAtATime } from "../../../client/_few-at-a-time";
import { LockedError } from "../../../client/_photo-answer";
import { leftOutText, type NoCopy } from "../../../client/_share-turns";
import { countedPhotos } from "../../../core/counted-photos";

const SAVES_AT_ONCE = 4;
const RETRY_WAITS_MS = [1000, 4000];

type Photo = { id: string; saveName: string };
type Trouble = "offline" | "disk-full" | "folder-gone" | "not-allowed" | "locked" | "failed";
export type FolderResult = { ending: "done" | "stopped" | Trouble; total: number; saved: number; already: number; missing: number; arriving: number };

export type FolderWork<Body> = {
  has(name: string): Promise<boolean>;
  fetch(photo: Photo, signal: AbortSignal): Promise<{ body: Body } | NoCopy>;
  write(name: string, body: Body, signal: AbortSignal): Promise<void>;
  wait(ms: number): Promise<void>;
};

const TROUBLES: Record<string, Trouble> = { TypeError: "offline", QuotaExceededError: "disk-full", NotFoundError: "folder-gone", NotAllowedError: "not-allowed" };

function troubleOf(error: unknown): Trouble {
  if (error instanceof LockedError) return "locked";
  return (error instanceof Error && TROUBLES[error.name]) || "failed";
}

// Two photos can share the 8 characters of the id in their names, and a folder on Windows or a Mac ignores capitals.
export function fileNames<P extends Photo>(photos: readonly P[]): P[] {
  const keyOf = ({ saveName }: P) => saveName.toLowerCase();
  const uses = new Map<string, number>();
  for (const photo of photos) uses.set(keyOf(photo), (uses.get(keyOf(photo)) ?? 0) + 1);
  return photos.map((photo) => (uses.get(keyOf(photo)) === 1 ? photo : { ...photo, saveName: photo.saveName.replace(/(\.[^.]*)?$/, `-${photo.id}$1`) }));
}

type Saving<Body> = { photos: readonly Photo[]; work: FolderWork<Body>; stop: AbortController; onProgress(done: number): void; onTrouble(error: unknown): void };

export async function saveToFolder<Body>({ photos, work, stop, onProgress, onTrouble }: Saving<Body>): Promise<FolderResult> {
  const { signal } = stop;
  const counts = { saved: 0, already: 0, missing: 0, arriving: 0 };
  let trouble: Trouble | null = null;
  let done = 0;

  async function saveOne(photo: Photo): Promise<keyof typeof counts> {
    if (await work.has(photo.saveName)) return "already";
    const fetched = await work.fetch(photo, signal);
    if (typeof fetched === "string") return fetched;
    await work.write(photo.saveName, fetched.body, signal);
    return "saved";
  }

  async function saveWithRetries(photo: Photo): Promise<keyof typeof counts> {
    for (const waitMs of RETRY_WAITS_MS) {
      try {
        return await saveOne(photo);
      } catch (error) {
        const mayPass = ["offline", "failed"].includes(troubleOf(error));
        if (!mayPass || signal.aborted) throw error;
        await work.wait(waitMs);
        if (signal.aborted) throw error;
      }
    }
    return saveOne(photo);
  }

  await mapFewAtATime([...photos], SAVES_AT_ONCE, async (photo) => {
    if (signal.aborted) return;
    try {
      counts[await saveWithRetries(photo)]++;
      onProgress(++done);
    } catch (error) {
      if (signal.aborted) return;
      trouble = troubleOf(error);
      stop.abort();
      onTrouble(error);
    }
  });
  const isStopped = signal.aborted && done < photos.length;
  return { ending: trouble ?? (isStopped ? "stopped" : "done"), total: photos.length, ...counts };
}

export function savingLabel(done: number, total: number): string {
  return `Saving ${done.toLocaleString("en")} of ${total.toLocaleString("en")}`;
}

export function savedWords({ ending, total, saved, already, missing, arriving }: FolderResult): string {
  const inFolder = saved + already;
  const soFar = `The folder has ${inFolder.toLocaleString("en")} of ${countedPhotos(total)}.`;
  switch (ending) {
    case "stopped":
      return `Stopped. ${soFar} To carry on, save to the same folder again.`;
    case "disk-full":
      return `The disk is full. ${soFar} Free up some space, then save to the same folder again to carry on.`;
    case "offline":
      return `The connection was lost. ${soFar} Check your signal, then save to the same folder again to carry on.`;
    case "folder-gone":
      return "The folder was moved or deleted. Choose a folder and save again.";
    case "not-allowed":
      return `The browser stopped this page from saving to the folder. ${soFar} Save to the same folder again and allow it to carry on.`;
    case "locked":
      return `The event is asking for its password or your invitation again. ${soFar} Reload the page, then save to the same folder again to carry on.`;
    case "failed":
      return `Something went wrong while saving. ${soFar} Save to the same folder again to carry on, or download the zip.`;
    case "done": {
      const savedText = saved > 0 ? `Saved ${countedPhotos(saved)} to the folder.` : "";
      const alreadyText = saved > 0 ? `${already.toLocaleString("en")} ${already === 1 ? "was" : "were"} already there.` : `${already === total ? "All " : ""}${countedPhotos(already)} ${already === 1 ? "was" : "were"} already in the folder.`;
      return [savedText, already > 0 ? alreadyText : "", leftOutText({ missing, arriving })].filter(Boolean).join(" ");
    }
  }
}
