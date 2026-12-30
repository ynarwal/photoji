import { STUDIO_BYTES, STUDIO_GB } from "../../../../core/studio-room";
import { photoTicks } from "../../plan";
import { gigabytes, storageLevel, type StorageLevel } from "./usage";

export const STORAGE_CSS = `
.storage { margin: 0 0 var(--space-lg); }
.storage .count { margin: 0; color: var(--faint); font: 400 14px/1.3 var(--font); }
.storage .count b { color: var(--fg); font: 500 24px/1 var(--mono); font-variant-numeric: tabular-nums; }
.storage .ticks { display: flex; gap: 3px; max-width: 28rem; margin: var(--space-sm) 0 0; }
.storage .ticks i { flex: 1; max-width: 6px; height: 16px; border-radius: 1px; background: var(--track); }
.storage .ticks i.on { background: var(--fg); }
.storage p.storage-advice { max-width: 40rem; margin: var(--space-sm) 0 0; color: var(--muted); font: 400 14px/1.5 var(--font); text-wrap: pretty; }
.storage .storage-advice b { color: var(--fg); font-weight: 600; }
`;

export const MAKE_ROOM = "To make room, delete an event you’ve finished with, or let one expire.";

const ADVICE: Record<Exclude<StorageLevel, "nothing">, { state: string; words: string }> = {
  "nearly full": { state: "Nearly full.", words: `Once it’s full, new uploads wait. ${MAKE_ROOM}` },
  full: { state: "Full, so new uploads wait.", words: "Nothing is deleted to make room. You can delete an event you’ve finished with, or let one expire, and waiting photos carry on." },
};

export function StorageBar({ usedBytes }: { usedBytes: number }) {
  const level = storageLevel(usedBytes);
  return (
    <section class="storage" aria-label="Storage on your plan">
      <p class="count">
        <b>{gigabytes(usedBytes)}</b> of {STUDIO_GB} GB used
      </p>
      <div class="ticks" aria-hidden="true">
        {photoTicks(usedBytes, STUDIO_BYTES).map((isOn) => (
          <i class={isOn ? "on" : undefined} />
        ))}
      </div>
      {level === "nothing" ? null : (
        <p class="storage-advice">
          <b>{ADVICE[level].state}</b> {ADVICE[level].words}
        </p>
      )}
    </section>
  );
}
