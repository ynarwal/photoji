export const LANDING_PICTURES_CSS = `
.landing .originals .tray { box-sizing: border-box; padding: var(--space-md); }
.landing .viewer { display: flex; flex-direction: column; height: 100%; overflow: hidden; border-radius: var(--radius-button); background: var(--photo-ground); color: #e8e8e8; box-shadow: var(--shadow-1); }
.landing .glass { position: relative; aspect-ratio: 1; overflow: hidden; touch-action: pan-y; }
.landing [data-scripted] .glass { cursor: crosshair; }
.landing .glass:focus-visible { outline: none; }
.landing .glass:focus-visible::after { content: ""; position: absolute; inset: 0; outline: 3px solid var(--gold); outline-offset: -3px; box-shadow: inset 0 0 0 5px var(--photo-ground); pointer-events: none; }
.landing .glass-photo { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; }
.landing .lens { position: absolute; left: 0; top: 0; width: 140px; height: 140px; overflow: hidden; border-radius: 50%; background: var(--photo-ground); box-shadow: 0 0 0 5px var(--print-white), 0 14px 34px rgba(0, 0, 0, 0.45); pointer-events: none; }
.landing .lens img { display: block; max-width: none; transform-origin: 0 0; }
.landing .viewer-bar { display: flex; flex: none; align-items: center; justify-content: space-between; gap: var(--space-md); min-height: 52px; padding: 0 var(--space-md); font: 600 15px/1.2 var(--font); }
.landing .viewer-bar b { flex: none; font-weight: 600; }
.landing .viewer-hint { color: #b4b4b4; font: 400 14px/1.4 var(--font); }
.landing .viewer-bar svg { width: 20px; height: 20px; }
.landing [data-scripted] .viewer-bar svg { display: none; }
@media (min-width: 600px) and (max-width: 899px) { .landing .glass { aspect-ratio: 4 / 3; } }
@media (min-width: 900px) {
  .landing .originals .tray { padding: var(--space-lg); }
  .landing .lens { width: 168px; height: 168px; }
  .landing .glass { aspect-ratio: 2 / 1; }
}
`;
