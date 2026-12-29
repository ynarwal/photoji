const ON_FIRST_SCREEN = "body.found-open:has(.first:not([hidden]))";

const FIRST_SCREEN_CSS = `
${ON_FIRST_SCREEN} { display: flex; flex-direction: column; min-height: 100vh; min-height: 100svh; }
${ON_FIRST_SCREEN} > main { flex: 1; display: flex; flex-direction: column; }
${ON_FIRST_SCREEN} :is(#toolbar, #create-event) { display: none; }
${ON_FIRST_SCREEN}:has(#add[hidden]) { padding-bottom: 0; }
${ON_FIRST_SCREEN}:has(#add[hidden]) :is(#bar, #top .actions) { display: none; }
${ON_FIRST_SCREEN} #found { flex: 1; display: flex; width: 100%; max-width: none; padding-bottom: calc(var(--space-sm) + env(safe-area-inset-bottom)); }
.first { flex: 1; display: flex; flex-direction: column; min-width: 0; text-align: center; }
#found .first h2 { font-size: clamp(44px, min(15vw, 16vh), 104px); line-height: 0.9; text-align: start; }
.first .crowd { flex: 1 1 0; min-height: 0; width: calc(100% + 2 * var(--space-md)); max-width: none; margin: var(--space-md) calc(-1 * var(--space-md)); object-fit: cover; object-position: 38% 0; }
#found .first p { max-width: 30rem; margin: 0 auto; text-wrap: balance; }
#found .first #found-begin { width: 100%; min-height: 58px; margin: var(--space-md) auto 0; font-size: 18px; }
#found .first .size { margin-top: var(--space-sm); color: var(--faint); font-size: 13px; }
#found .first .text-link { margin: 0 auto; }
@media (min-width: 600px) {
  .first { align-items: center; padding-top: clamp(8px, 5vh, 64px); }
  .first .crowd { order: 1; flex-basis: 180px; margin-bottom: calc(-1 * var(--space-sm) - env(safe-area-inset-bottom)); object-position: 50% 0; }
  #found .first p { margin-top: var(--space-md); font-size: 17px; }
  #found .first #found-begin { width: 20rem; }
}
@media (max-height: 520px) { .first .crowd { display: none; } }
`;

const FOUND_CSS = `
#found h2, #found-here { font: 700 clamp(40px, min(12.8vw, 13vh), 84px)/0.94 var(--font-head); letter-spacing: -0.04em; text-wrap: balance; }
#found h2 { margin: 0; }
#found h2:focus { outline: none; }
#found h2:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
#found p { max-width: 36rem; margin: var(--space-sm) 0 var(--space-md); color: var(--muted); text-wrap: pretty; }
#found button { width: auto; margin: 0; }
#found .text-link { padding: 0; border: 0; background: none; color: var(--fg); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-underline-offset: 3px; }
#found-results { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: var(--space-sm); }
#found-results > * { flex: 0 0 100%; min-width: 0; }
#found #found-here { isolation: isolate; max-width: none; margin: 0; color: var(--fg); line-height: 1.1; }
.you { position: relative; display: inline-block; margin-inline: 0.18em; }
.you .loop { inset: 50% auto auto 50%; z-index: -1; width: 2.16em; height: 1.36em; transform: translate(-50%, -44%); }
.draws .loop path { animation: loop-draws 600ms var(--ease); }
@keyframes loop-draws { from { stroke-dashoffset: 1; } }
#found #found-here:not([hidden]) + h2 { margin-top: var(--space-sm); font: 600 17px/1.3 var(--font); letter-spacing: -0.01em; }
#found-here:not([hidden]) ~ :is(h2, #found-progress) { flex: 0 1 auto; }
#found #found-progress { margin: var(--space-xs) 0 0; font-variant-numeric: tabular-nums; }
#found #found-progress:empty { display: none; }
#found-bar { height: 4px; margin-top: var(--space-sm); border: 0; border-radius: 2px; overflow: hidden; appearance: none; background: var(--line); }
#found-bar::-webkit-progress-bar { background: var(--line); }
#found-bar::-webkit-progress-value { background: var(--accent); transition: width var(--dur-base) var(--ease); }
#found-bar::-moz-progress-bar { background: var(--accent); }
#found #found-new { margin: var(--space-xs) 0 0; color: var(--fg); font-weight: 600; }
#found-announce { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
#found-keep { margin-top: var(--space-sm); }
.keep-buttons, #found .found-actions { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
#found-download { margin: 0; }
#found .keep-buttons button { min-height: 52px; padding: 0 22px; font-variant-numeric: tabular-nums; }
#found #found-keep-hint { margin: var(--space-xs) 0 0; font-size: 13px; line-height: 1.4; }
#found-none { margin-bottom: var(--space-lg); }
#found-none:not([hidden]) ~ .may-miss, #found-none:not([hidden]) ~ .found-actions #found-again { display: none; }
#found-more { margin-top: var(--space-lg); }
#found-more p { margin-bottom: var(--space-sm); }
#found .found-actions { margin-top: var(--space-lg); }
#found-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3px; flex-basis: calc(100% + 2 * var(--space-md)); margin: 12px calc(-1 * var(--space-md)) var(--space-lg); }
#found-grid:empty { display: none; }
#found-grid figure { min-width: 0; aspect-ratio: 1; background: var(--line); }
#found-grid .leads { grid-column: 1 / -1; aspect-ratio: 3 / 2; }
#found-grid .leads :is(button, img) { height: 100%; aspect-ratio: auto; }
#found #found-grid button.open { width: 100%; }
#found-grid figure > :not(button.open) { display: none; }
@media (min-width: 600px) { #found-grid { grid-template-columns: repeat(4, 1fr); } #found-grid .leads { grid-area: span 2 / span 2; aspect-ratio: auto; } }
@media (max-width: 599px) {
  .photos-first .keep-buttons { position: fixed; z-index: 3; right: calc(var(--space-md) + env(safe-area-inset-right)); bottom: calc(8px + env(safe-area-inset-bottom)); left: calc(76px + env(safe-area-inset-left)); flex-wrap: nowrap; }
  .photos-first .keep-buttons > * { flex: 1 1 auto; min-width: 0; }
  .photos-first #found #found-download-button { width: 100%; }
  .photos-first #found .keep-buttons button { padding: 0 12px; line-height: 1.15; text-wrap: balance; }
}
@media (forced-colors: active) { .you .loop { z-index: 1; } }
@media (prefers-reduced-motion: reduce) { #found-bar::-webkit-progress-value { transition: none; } .draws .loop path { animation: none; } }
`;

const SELFIE_CSS = `
#selfie-sheet .note { color: var(--muted); font-size: 13px; line-height: 1.5; }
#selfie-status { color: var(--fg); font-weight: 600; text-wrap: balance; }
#selfie-status:empty, #looking { display: none; }
@media (hover: hover) and (pointer: fine) { #selfie-choose { display: none; } }
`;

// Sent with the selfie sheet, so pages without one don't load it.
export const LOOKING_CSS = `
#selfie-sheet.looking > :not(.sheet-header, #looking, #selfie-status) { display: none; }
#selfie-sheet.looking[open] { inset: 0; display: flex; flex-direction: column; justify-content: flex-end; width: 100%; max-width: none; height: 100vh; height: 100dvh; max-height: none; margin: 0; padding: 0 var(--space-md) calc(var(--space-xl) + env(safe-area-inset-bottom)); overflow: hidden; border-radius: 0; background: var(--black); color: #ffffff; text-align: center; animation: none; }
.looking::before { content: none !important; }
#selfie-sheet.looking .sheet-header { position: absolute; z-index: 1; top: calc(var(--space-sm) + env(safe-area-inset-top)); right: var(--space-sm); margin: 0; }
.looking .sheet-header h2 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
#selfie-sheet.looking .sheet-close { border-radius: 50%; background: rgba(13, 13, 12, 0.6); color: #ffffff; }
.looking #looking { display: block; }
.looking #selfie-status { position: relative; margin: var(--space-sm) 0 0; color: var(--muted-dark); font-weight: 400; }
#looking .frame { position: absolute; inset: 0; overflow: hidden; container-type: size; }
#looking img { display: block; width: 100%; height: 100%; object-fit: cover; }
#looking img:not([src]) { visibility: hidden; }
#looking .frame::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to top, var(--black) 14%, transparent 44%), radial-gradient(ellipse 44cqw 48cqw at 50% 42%, transparent 90%, rgba(13, 13, 12, 0.6) 116%); }
#looking .loop { z-index: 1; inset: 42% auto auto 50%; width: 80%; height: auto; transform: translate(-50%, -50%); }
#looking .loop path { animation: loop-looks 45s linear both; }
@keyframes loop-looks { from { stroke-dashoffset: 1; } 2% { stroke-dashoffset: 0.68; } 12% { stroke-dashoffset: 0.42; } 40% { stroke-dashoffset: 0.2; } to { stroke-dashoffset: 0.08; } }
#looking p { position: relative; margin: 0; font: 700 30px/1.1 var(--font-head); letter-spacing: -0.03em; }
@media (min-aspect-ratio: 3/4) {
  #looking .frame { inset: calc(var(--space-lg) + env(safe-area-inset-top)) auto auto 50%; height: calc(100% - 172px); aspect-ratio: 3 / 4; border-radius: var(--radius-sheet); transform: translateX(-50%); }
  #looking .frame::after { background: radial-gradient(ellipse 37cqw 41cqw at 50% 45%, transparent 90%, rgba(13, 13, 12, 0.6) 116%); }
  #looking .loop { top: 45%; width: 68%; }
}
@media (prefers-reduced-motion: reduce) { #looking .loop path { animation: none; stroke-dashoffset: 0.08; } }
@media (prefers-reduced-motion: no-preference) {
  .looking .loop, body:not(:has(#selfie-sheet[open])) #found-here:not(.draws) .loop { view-transition-name: found-you; }
  ::view-transition { pointer-events: none; }
  ::view-transition-group(found-you) { animation-duration: 420ms; animation-timing-function: var(--ease); }
}
`;

export const FACES_TAB_CSS = `
#found { display: none; }
body.found-open #found { display: block; max-width: calc(var(--photos) + 2 * var(--space-md)); margin: 0 auto; padding: var(--space-sm) var(--space-md) var(--space-xl); }
body.found-open :is(#roll, #empty, #empty-mine, #chips, #highlights-note, #new-photos, #digest-open, #filter-btn, #select-toggle, .welcome) { display: none; }
body.photos-first.found-open #download-all, body.no-face-search #found-tab { display: none; }
${FOUND_CSS.trim()}
${FIRST_SCREEN_CSS.trim()}
${SELFIE_CSS.trim()}
`;
