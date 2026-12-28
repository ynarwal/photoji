import { REVEAL_CSS } from "./landing-reveal-styles";
import { DOOR_CSS } from "./landing-door-styles";
import { LANDING_SCENE_CSS, LANDING_STEPS_CSS } from "./landing-steps-styles";

const TRAY_CSS = `
.landing .tray { margin-top: 48px; border-radius: var(--radius-control); background: var(--surface-2); box-shadow: var(--shadow-recess); color: var(--fg); }
.landing :is(.paid-tag, .free-tag) { display: inline-flex; align-items: center; height: 22px; padding: 0 7px; border-radius: var(--radius-button); background: var(--gold); color: var(--on-gold); font: 500 12px/1 var(--mono); }
.landing .free-tag { background: var(--surface-2); color: var(--muted); }
.landing .lede .paid-tag { margin-right: 10px; vertical-align: 2px; }
.landing .demo-news { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
`;

const ACCESS_CSS = `
.landing .access .tray { position: relative; display: grid; grid-template-columns: 1fr 1fr; justify-items: center; gap: 0 var(--space-sm); padding: var(--space-md) 12px var(--space-lg); }
.landing .ways { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); grid-column: 1 / -1; width: 100%; max-width: 30rem; padding: 3px; border-radius: var(--radius-pill); background: color-mix(in srgb, #000000 6%, var(--surface-2)); box-shadow: var(--shadow-recess); isolation: isolate; }
.landing .ways::before { content: ""; position: absolute; inset: 3px auto 3px 3px; z-index: -1; width: calc((100% - 6px) / 3); border-radius: var(--radius-pill); background: var(--surface-3); box-shadow: var(--shadow-key); transition: transform var(--dur-base) var(--ease); }
.landing .ways:has([value="password"]:checked)::before { transform: translateX(100%); }
.landing .ways:has([value="invite"]:checked)::before { transform: translateX(200%); }
.landing .ways label { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 64px; margin: 0; padding: 8px 2px; color: var(--muted); font: 600 14px/1.2 var(--font); cursor: pointer; }
.landing .ways label:has(:checked), .landing .ways label:hover { color: var(--fg); }
.landing .ways input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.landing .ways label:has(:focus-visible) { outline: 2px solid var(--fg); outline-offset: 2px; border-radius: var(--radius-pill); }
.landing .rule { grid-column: 1 / -1; min-height: 3em; max-width: 24em; margin: var(--space-md) 0; font: 400 17px/1.5 var(--font); text-align: center; text-wrap: balance; }
.landing .access [data-way] { display: none; }
.landing .access:has([value="link"]:checked) [data-way="link"], .landing .access:has([value="password"]:checked) [data-way="password"], .landing .access:has([value="invite"]:checked) [data-way="invite"] { display: revert; }
.landing .door { --zoom: 0.45; margin: 0; }
@media (min-width: 360px) { .landing .door { --zoom: 0.53; } }
@media (min-width: 390px) { .landing .door { --zoom: 0.58; } }
@media (min-width: 480px) { .landing .door { --zoom: 0.72; } }
.landing .door .device { padding: 6px; border-radius: var(--radius-sheet); }
.landing .door .screen { border-radius: calc(var(--radius-sheet) - 6px); }
.landing .door .frame { width: 250px; height: 430px; }
.landing .door .top { padding-inline: 16px; }
.landing .door .track { margin-inline: 12px; }
.landing .door .photos { margin-top: 12px; }
.landing .gate { position: absolute; inset: 0; background: var(--bg); color: var(--fg); }
.landing .gate-top { display: flex; align-items: center; height: 60px; padding: 0 16px; border-bottom: 1px solid var(--hairline); font: 600 18px/1.25 var(--font); white-space: nowrap; overflow: hidden; }
.landing .gate p { margin: 0 16px; }
.landing .gate .gate-lead { margin-top: 28px; font: 400 22px/1.32 var(--font); text-wrap: balance; }
.landing .gate .gate-label { margin-top: 20px; color: var(--muted); font: 600 14px/1.25 var(--font); }
.landing .gate-field { height: 52px; margin: 8px 16px 12px; padding: 0 16px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-control); background: var(--raised); font: 400 22px/50px var(--font); letter-spacing: 2px; }
.landing .gate-button { display: grid; place-items: center; height: 52px; margin: 0 16px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font); }
.landing .gate .gate-error { display: flex; align-items: center; gap: 10px; margin-top: 48px; font: 600 22px/1.25 var(--font); }
.landing .gate-error::before { content: ""; width: 9px; height: 9px; border-radius: 50%; background: var(--danger-text); }
.landing .gate .gate-text { margin-top: 10px; color: var(--muted); font: 400 18px/1.5 var(--font); }
.landing .stranger .gate { animation: gate-arrives var(--dur-base) var(--ease); }
.landing .guest .gate { opacity: 0; animation: gate-opens 1s var(--ease); }
.landing .access:has([value="invite"]:checked) .guest .page { animation: invite-opens var(--dur-slow) var(--ease); }
.landing .access:has([value="link"]:checked) .guest .page { animation: link-opens var(--dur-slow) var(--ease); }
@keyframes gate-arrives { from { opacity: 0; } }
@keyframes gate-opens { 0%, 50% { opacity: 1; transform: none; } to { opacity: 0; transform: scale(1.06); } }
@keyframes invite-opens { from { opacity: 0; transform: scale(0.94); } }
@keyframes link-opens { from { opacity: 0; transform: scale(0.94); } }
@media (prefers-reduced-motion: reduce) {
  .landing .ways::before { transition: none; }
  .landing .door :is(.gate, .page) { animation: none !important; }
}
.landing .door figcaption { display: grid; gap: 2px; margin-bottom: 12px; padding-left: 7px; color: var(--muted); font: 400 13px/1.5 var(--font); }
.landing .door figcaption b { color: var(--fg); font: 600 15px/1.25 var(--font); }
.landing .outcome { display: flex; align-items: center; gap: 6px; color: var(--fg); font: 600 13px/1.5 var(--font); }
.landing .outcome svg { width: 16px; height: 16px; }
.landing .guest .outcome { color: var(--live-ink); }
@media (max-width: 359px) { .landing .rule { min-height: 4.5em; } }
@media (min-width: 900px) {
  .landing .access .tray { grid-template-columns: minmax(0, 5fr) auto auto; grid-template-rows: 1fr auto auto 1fr; justify-items: start; gap: 0 32px; padding: 40px; }
  .landing .ways { grid-area: 2 / 1; max-width: 26rem; }
  .landing .ways label { font-size: 16px; }
  .landing .rule { grid-area: 3 / 1; margin: var(--space-lg) 0 0; font-size: 22px; line-height: 1.4; text-align: left; }
  .landing .door { --zoom: 0.68; grid-row: 1 / -1; }
  .landing .door .device { padding: 10px; border-radius: 44px; }
  .landing .door .screen { border-radius: 34px; }
  .landing .door figcaption { padding-left: 10px; font-size: 15px; }
  .landing .door figcaption b { font-size: 17px; }
  .landing .outcome { font-size: 15px; }
}
@media (min-width: 1200px) {
  .landing .access .tray { column-gap: 48px; padding: 56px 64px 40px; }
  .landing .door { --zoom: 1.08; }
}
`;

// The groove is the input itself and the key is its thumb, so the whole 44px height can be dragged.
const SLIDER_KEY = "width: 44px; height: 38px; border: 0; border-radius: var(--radius-pill); background: radial-gradient(circle, var(--live) 0 3px, transparent 3.5px) var(--surface-3); box-shadow: var(--shadow-key), var(--shadow-1);";

const SLIDER_CSS = `
.landing input.slider { appearance: none; -webkit-appearance: none; display: block; width: 100%; max-width: none; height: 44px; min-height: 44px; margin: 0; padding: 0 3px; border: 0; border-radius: var(--radius-pill); background: color-mix(in srgb, #000000 8%, var(--surface-2)); box-shadow: var(--shadow-recess); cursor: grab; touch-action: pan-y; }
.landing input.slider:active { cursor: grabbing; }
.landing input.slider:focus { background-color: color-mix(in srgb, #000000 8%, var(--surface-2)); box-shadow: var(--shadow-recess); }
.landing input.slider::-webkit-slider-thumb { -webkit-appearance: none; ${SLIDER_KEY} }
.landing input.slider::-moz-range-thumb { ${SLIDER_KEY} }
@media (prefers-reduced-motion: no-preference) {
  .landing .shown input.slider::-webkit-slider-thumb { animation: slider-nudge 900ms var(--ease) 800ms; }
  .landing .shown input.slider::-moz-range-thumb { animation: slider-nudge 900ms var(--ease) 800ms; }
}
@keyframes slider-nudge { 35% { transform: translateX(14px); } }
`;

export const LANDING_DEMO_CSS = TRAY_CSS + LANDING_SCENE_CSS + LANDING_STEPS_CSS + ACCESS_CSS + DOOR_CSS + SLIDER_CSS + REVEAL_CSS;
