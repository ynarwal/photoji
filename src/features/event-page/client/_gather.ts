// Puts requests for single things together. The first goes at once, and any that come in the next `gapMs` share one.
export function createGatherer<T>(load: (ids: string[]) => Promise<T>, { gapMs, most }: { gapMs: number; most: number }): (id: string) => Promise<T> {
  type Waiting = { id: string; resolve(found: T): void; reject(error: unknown): void };
  const waiting: Waiting[] = [];
  let isResting = false;

  function sendWaiting(): void {
    isResting = waiting.length > 0;
    if (!isResting) return;
    const batch = waiting.splice(0, most);
    void load(batch.map(({ id }) => id)).then(
      (found) => batch.forEach(({ resolve }) => resolve(found)),
      (error: unknown) => batch.forEach(({ reject }) => reject(error)),
    );
    setTimeout(sendWaiting, gapMs);
  }

  return (id) =>
    new Promise((resolve, reject) => {
      waiting.push({ id, resolve, reject });
      if (!isResting) sendWaiting();
    });
}
