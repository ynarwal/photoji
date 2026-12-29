import { STUDIO_BYTES } from "../../../../core/studio-room";

const GB = 1000 ** 3;
const NEARLY_FULL_BYTES = STUDIO_BYTES * 0.8;
const DROP_BEFORE_TELLING_AGAIN = GB;

export type StorageLevel = "nothing" | "nearly full" | "full";

export function storageLevel(usedBytes: number): StorageLevel {
  if (usedBytes >= STUDIO_BYTES) return "full";
  return usedBytes >= NEARLY_FULL_BYTES ? "nearly full" : "nothing";
}

// Rounded down, so it never says 200 before the plan is full.
export function gigabytes(bytes: number): string {
  const used = bytes / GB;
  if (used >= 10) return String(Math.floor(used));
  const tenths = Math.floor(used * 10) / 10;
  return bytes > 0 ? String(Math.max(0.1, tenths)) : "0";
}

const FULLNESS: Record<StorageLevel, number> = { nothing: 0, "nearly full": 1, full: 2 };

export function storageNews(told: StorageLevel, usedBytes: number): { told: StorageLevel; sends: boolean } | null {
  const level = storageLevel(usedBytes);
  if (FULLNESS[level] > FULLNESS[told]) return { told: level, sends: true };
  const settledLevel = storageLevel(usedBytes + DROP_BEFORE_TELLING_AGAIN);
  return FULLNESS[settledLevel] < FULLNESS[told] ? { told: settledLevel, sends: false } : null;
}
