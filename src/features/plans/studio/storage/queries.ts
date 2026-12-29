import type { StorageLevel } from "./usage";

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

export type SubscriberStorage = { isRunning: boolean; usedBytes: number };

// The signed-in host's plan, whether it runs or has ended, or null for a host who never had one.
export async function findSubscriberStorage(env: Env, tokenHash: string): Promise<SubscriberStorage | null> {
  const row = await env.DB.prepare(
    `SELECT works_until > ?2 AS is_running, (SELECT COALESCE(SUM(photo_bytes), 0) FROM events WHERE studio_id = studios.id AND plan = 'studio' AND expires_at > ?2) AS used
      FROM studios WHERE subscription_id IS NOT NULL AND email = (SELECT email FROM sessions WHERE token_hash = ?1 AND expires_at > ?2)`,
  ).bind(tokenHash, Date.now()).first();
  return row ? { isRunning: row.is_running === 1, usedBytes: bytesIn(row, "used") } : null;
}

export async function findUsedBytes(env: Env, studioId: number, now: number): Promise<number> {
  const row = await env.DB.prepare("SELECT COALESCE(SUM(photo_bytes), 0) AS used FROM events WHERE studio_id = ?1 AND plan = 'studio' AND expires_at > ?2").bind(studioId, now).first();
  return bytesIn(row ?? {}, "used");
}

export type StudioUsage = { id: number; email: string; told: StorageLevel; usedBytes: number };

const LEVELS: readonly StorageLevel[] = ["nothing", "nearly full", "full"];

function parseUsage(row: Record<string, unknown>): StudioUsage {
  const told = LEVELS.find((level) => level === row.storage_told);
  if (!told || typeof row.email !== "string") throw new Error(`Studio ${String(row.id)} has a storage level this version can't read`);
  return { id: bytesIn(row, "id"), email: row.email, told, usedBytes: bytesIn(row, "used") };
}

export async function runningStudioUsage(env: Env, now: number): Promise<StudioUsage[]> {
  const rows = await env.DB.prepare(
    `SELECT id, email, storage_told, (SELECT COALESCE(SUM(photo_bytes), 0) FROM events WHERE studio_id = studios.id AND plan = 'studio' AND expires_at > ?1) AS used
      FROM studios WHERE works_until > ?1 ORDER BY id`,
  ).bind(now).all();
  return rows.results.map(parseUsage);
}

export async function changeToldLevel(env: Env, studioId: number, from: StorageLevel, to: StorageLevel): Promise<boolean> {
  const changed = await env.DB.prepare("UPDATE studios SET storage_told = ?3 WHERE id = ?1 AND storage_told = ?2").bind(studioId, from, to).run();
  return changed.meta.changes === 1;
}
