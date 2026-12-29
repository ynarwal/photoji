const EVENTS_AT_ONCE = 100;

function bytesIn(row: Record<string, unknown>, column: string): number {
  const value = row[column];
  if (typeof value !== "number") throw new Error(`A storage row has no number in ${column}`);
  return value;
}

type Recount = { eventId: number; isNew: boolean; isRight: boolean; difference: string };

function parseRecount(row: Record<string, unknown>): Recount {
  const [photos, copies] = [bytesIn(row, "photos"), bytesIn(row, "copies")];
  return {
    eventId: bytesIn(row, "id"),
    isNew: row.photo_bytes === null || row.copy_bytes === null,
    isRight: row.photo_bytes === photos && row.copy_bytes === copies,
    difference: `it said ${String(row.photo_bytes)} and ${String(row.copy_bytes)} bytes, and its photos add up to ${photos} and ${copies}`,
  };
}

async function recountsAfter(env: Env, eventId: number): Promise<Recount[]> {
  const rows = await env.DB.prepare(
    `SELECT events.id, events.photo_bytes, events.copy_bytes, COALESCE(SUM(photos.original_bytes), 0) AS photos, COALESCE(SUM(photos.copy_bytes), 0) AS copies
      FROM (SELECT id, photo_bytes, copy_bytes FROM events WHERE studio_id IS NOT NULL AND id > ?1 ORDER BY id LIMIT ?2) AS events
      LEFT JOIN photos ON photos.event_id = events.id GROUP BY events.id ORDER BY events.id`,
  ).bind(eventId, EVENTS_AT_ONCE).all();
  return rows.results.map(parseRecount);
}

async function saveTotals(env: Env, eventIds: number[]): Promise<void> {
  await env.DB.prepare(
    `UPDATE events SET photo_bytes = (SELECT COALESCE(SUM(original_bytes), 0) FROM photos WHERE event_id = events.id),
      copy_bytes = (SELECT COALESCE(SUM(copy_bytes), 0) FROM photos WHERE event_id = events.id)
      WHERE id IN (SELECT value FROM json_each(?))`,
  ).bind(JSON.stringify(eventIds)).run();
}

export async function recountStudioEvents(env: Env): Promise<void> {
  let lastId = 0;
  for (;;) {
    const recounts = await recountsAfter(env, lastId);
    const last = recounts.at(-1);
    if (!last) return;
    const wrong = recounts.filter(({ isRight }) => !isRight);
    for (const { eventId, isNew, difference } of wrong) {
      if (!isNew) console.warn(`put right the storage total of event ${eventId}: ${difference}`);
    }
    if (wrong.length > 0) await saveTotals(env, wrong.map(({ eventId }) => eventId));
    lastId = last.eventId;
  }
}
