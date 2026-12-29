export const LOOKING_CSS = `
#selfie-sheet.looking > :not(.sheet-header, #looking, #selfie-status) { display: none; }
#selfie-sheet.looking[open] { inset: 0; display: flex; flex-direction: column; justify-content: flex-end; width: 100%; max-width: none; height: 100vh; height: 100dvh; max-height: none; margin: 0; padding: 0 var(--space-md) calc(var(--space-xl) + env(safe-area-inset-bottom)); overflow: hidden; border-radius: 0; background: var(--black); color: #ffffff; text-align: center; animation: none; }
#selfie-sheet.looking::before { display: none; }
#selfie-sheet.looking .sheet-header { position: absolute; z-index: 1; top: calc(var(--space-sm) + env(safe-area-inset-top)); right: var(--space-sm); margin: 0; }
#selfie-sheet.looking h2 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
#selfie-sheet.looking .sheet-close { border-radius: 50%; background: rgba(13, 13, 12, 0.6); color: #ffffff; }
#selfie-sheet.looking #looking { display: block; }
#selfie-sheet.looking #selfie-status { position: relative; margin: var(--space-sm) 0 0; color: var(--muted-dark); font-weight: 400; }
#looking .frame { position: absolute; inset: 0; overflow: hidden; }
#looking img { display: block; width: 100%; height: 100%; object-fit: cover; }
#looking img:not([src]) { visibility: hidden; }
#looking .frame::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to top, var(--black) 14%, transparent 44%), radial-gradient(ellipse 44vw 48vw at 50% 42%, transparent 90%, rgba(13, 13, 12, 0.6) 116%); }
#looking .loop { z-index: 1; inset: 42% auto auto 50%; width: 80%; height: auto; transform: translate(-50%, -50%); }
#looking .loop path { animation: loop-looks 45s linear both; }
@keyframes loop-looks { from { stroke-dashoffset: 1; } 2% { stroke-dashoffset: 0.68; } 12% { stroke-dashoffset: 0.42; } 40% { stroke-dashoffset: 0.2; } to { stroke-dashoffset: 0.08; } }
#looking p { position: relative; margin: 0; font: 700 30px/1.1 var(--font-head); letter-spacing: -0.03em; }
@media (min-aspect-ratio: 3/4) {
  #looking .frame { inset: calc(var(--space-lg) + env(safe-area-inset-top)) auto auto 50%; height: calc(100% - 172px); aspect-ratio: 3 / 4; border-radius: var(--radius-sheet); transform: translateX(-50%); }
  #looking .frame::after { background: radial-gradient(ellipse 37% 31% at 50% 45%, transparent 90%, rgba(13, 13, 12, 0.6) 116%); }
  #looking .loop { top: 45%; width: 68%; }
}
@media (prefers-reduced-motion: reduce) { #looking .loop path { animation: none; stroke-dashoffset: 0.08; } }
@media (prefers-reduced-motion: no-preference) {
  #selfie-sheet.looking .loop, body:not(:has(#selfie-sheet[open])) #found-here:not(.draws) .loop { view-transition-name: found-you; }
  ::view-transition { pointer-events: none; }
  ::view-transition-group(found-you) { animation-duration: 420ms; animation-timing-function: var(--ease); }
}
`;
