export type Progress = { ready: number; failed: number; total: number; isStuck: boolean };
export type PrepareTools<Sealed> = {
  getReady(): Promise<void>;
  seal(photoId: string): Promise<Sealed | null>;
  save(sealed: Sealed[]): Promise<void>;
  onProgress(progress: Progress): void;
};
export type PrepareQueue = { add(photoIds: readonly string[]): Promise<void>; carryOn(): Promise<void> };

export type Uploaded = { id: string; display: Blob | null };

const SAVED_TOGETHER = 10;
const MOST_ON_A_PHONE = 30;

export function createPrepareQueue<Sealed>(tools: PrepareTools<Sealed>): PrepareQueue {
  const seen = new Set<string>();
  const waiting: string[] = [];
  let ready = 0;
  let failed = 0;
  let isRunning = false;

  const report = (isStuck: boolean) => tools.onProgress({ ready, failed, total: seen.size, isStuck });

  async function work(): Promise<void> {
    let batch: { id: string; sealed: Sealed }[] = [];
    try {
      for (let id = waiting[0]; id !== undefined; id = waiting[0]) {
        report(false);
        const sealed = await tools.seal(id);
        waiting.shift();
        if (sealed === null) failed++;
        else batch.push({ id, sealed });
        const isTimeToSave = batch.length === SAVED_TOGETHER || waiting.length === 0;
        if (!isTimeToSave || batch.length === 0) continue;
        await tools.save(batch.map((photo) => photo.sealed));
        ready += batch.length;
        batch = [];
      }
    } catch (error) {
      waiting.unshift(...batch.map(({ id }) => id));
      throw error;
    }
  }

  async function carryOn(): Promise<void> {
    if (isRunning || waiting.length === 0) return;
    isRunning = true;
    try {
      await tools.getReady();
      await work();
      report(false);
    } catch (error) {
      console.warn("Getting photos ready for face search stopped.", error);
      report(true);
    } finally {
      isRunning = false;
    }
  }

  return {
    add(photoIds) {
      const fresh = photoIds.filter((id) => !seen.has(id));
      for (const id of fresh) seen.add(id);
      waiting.push(...fresh);
      return carryOn();
    },
    carryOn,
  };
}

export function parseUploaded(detail: unknown): Uploaded | null {
  const hasId = typeof detail === "object" && detail !== null && "id" in detail && typeof detail.id === "string";
  if (!hasId) return null;
  const isAlreadyThere = "isAlreadyThere" in detail && detail.isAlreadyThere === true;
  if (isAlreadyThere) return null;
  const display = "display" in detail && detail.display instanceof Blob ? detail.display : null;
  return { id: String(detail.id), display };
}

export function startsByItself(photos: number, isPhone: boolean): boolean {
  return !isPhone || photos <= MOST_ON_A_PHONE;
}

const photoWords = (count: number) => (count === 1 ? "1 photo" : `${count} photos`);

export function offerText(photos: number): string {
  return `${photoWords(photos)} can be made ready for fast face search. This downloads a copy of each, so use wifi.`;
}

export function progressLine({ ready, failed, total, isStuck }: Progress): string | null {
  if (isStuck) return `Getting photos ready for face search stopped at ${ready} of ${total}. Check your connection, then reload the page to carry on.`;
  if (ready + failed < total) return `Getting photos ready for face search: ${ready} of ${total}. Keep this page open.`;
  if (failed > 0) return `Couldn’t get ${photoWords(failed)} ready for face search. Guests’ phones will check ${failed === 1 ? "it" : "them"} instead, which is slower.`;
  return null;
}
