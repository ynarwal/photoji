import { SHEET } from "../drawn/contact-sheet";

const HERO_CSS = `
.landing main > .hero { display: flex; flex-direction: column; min-height: calc(max(100vh, 620px) - 72px); min-height: calc(max(100svh, 620px) - 72px); padding: 0; overflow: hidden; }
.hero h1 { --size: min(calc((100vw - 2 * var(--pad)) / 5.66), 40vh); margin: clamp(8px, 2vh, 28px) var(--pad) 0; margin-left: calc(var(--pad) - var(--size) * 0.03); font-size: var(--size); line-height: 0.84; letter-spacing: -0.04em; white-space: nowrap; }
.pitch { display: flex; align-items: center; justify-content: space-between; gap: 40px; padding: clamp(20px, 3.4vh, 40px) var(--pad) clamp(20px, 3.6vh, 44px); }
.pitch p { max-width: 41rem; text-wrap: balance; font: 500 clamp(18px, 1.5vw, 24px)/1.38 var(--font); }
.crowd { position: relative; overflow: hidden; }
.crowd img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 0; }
.hero .crowd { flex: 1; min-height: 220px; }
@media (max-width: 760px) {
  .hero h1 { --size: min(30.5vw, 17vh); width: min-content; margin-top: 8px; line-height: 0.82; white-space: normal; }
  .pitch { flex-direction: column; align-items: stretch; gap: 20px; }
}
@media (prefers-reduced-motion: no-preference) {
  .hero .loop path { animation: find-her 900ms cubic-bezier(0.6, 0.1, 0.25, 1) 500ms backwards; }
  @keyframes find-her { from { stroke-dashoffset: 1.02; } }
}
`;

const SHEET_CSS = `
.sheet h2 span { display: block; color: var(--yellow); }
.frames { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 12px 10px; margin-top: clamp(40px, 4.4vw, 72px); counter-reset: frame 411; }
.frame { position: relative; counter-increment: frame; }
.photo { display: block; aspect-ratio: 3 / 2; background: var(--sheet) calc(var(--column) * 100% / ${SHEET.columns - 1}) calc(var(--row) * 100% / ${SHEET.rows - 1}) / ${SHEET.columns * 100}% ${SHEET.rows * 100}%; }
.frame .photo { opacity: 0.36; }
.frame::after { content: counter(frame); display: block; margin-top: 4px; color: var(--muted); font: 500 12px/1 var(--font); font-variant-numeric: tabular-nums; }
.frame.hers::after { color: var(--yellow); }
.frame.hers .photo { opacity: 1; }
.frame .loop { height: auto; aspect-ratio: 3 / 2; z-index: 1; }
.sheet .example { margin-top: 20px; color: var(--muted); font-size: 16px; }
.steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 40px clamp(28px, 4vw, 72px); margin: clamp(48px, 5vw, 80px) 0 0; padding: 0; list-style: none; }
.steps p { max-width: 25rem; margin-top: 10px; color: var(--muted); }
@media (max-width: 1000px) { .frames { grid-template-columns: repeat(8, minmax(0, 1fr)); } }
@media (max-width: 760px) {
  .frames { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px 8px; }
  .steps { grid-template-columns: minmax(0, 1fr); gap: 32px; }
}
@media (prefers-reduced-motion: no-preference) {
  .frame .photo { transition: opacity 900ms var(--ease) 300ms; }
  .frame .loop path { transition: stroke-dashoffset 560ms cubic-bezier(0.6, 0.1, 0.25, 1) calc(300ms + var(--place) * 130ms); }
  .frames.looking .photo { opacity: 0.72; }
  .frames.looking .loop path { stroke-dashoffset: 1.04; }
}
`;

const GALLERY_CSS = `
.landing main > .gallery { padding-bottom: 0; overflow: hidden; }
.beside, .promise { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); gap: 28px clamp(28px, 5vw, 88px); align-items: end; }
.beside p { color: var(--muted); font-size: 20px; line-height: 1.5; }
.phones { position: relative; display: grid; grid-template-columns: repeat(3, minmax(0, 340px)); justify-content: center; gap: clamp(20px, 5.4vw, 92px); margin-top: clamp(48px, 5.4vw, 88px); }
.phone { container-type: inline-size; aspect-ratio: 340 / 610; }
.screen { position: relative; display: flex; flex-direction: column; height: 100%; padding: 0 5.6cqw 6cqw; border: 3.4cqw solid var(--on-yellow); border-bottom: 0; border-radius: 15cqw 15cqw 0 0; background: #ffffff; overflow: hidden; }
.landing .screen p { flex: none; }
.landing .screen .studio { display: flex; align-items: center; justify-content: space-between; padding: 9cqw 0 5cqw; font: 700 5.4cqw/1 var(--font-head); letter-spacing: -0.02em; }
.studio b { font-weight: 700; }
.studio span { padding: 2.8cqw 4.4cqw; border-radius: var(--radius-pill); background: var(--surface-2); font: 600 4.1cqw/1 var(--font); letter-spacing: 0; }
.landing .screen .big { font: 700 15cqw/0.9 var(--font-head); letter-spacing: -0.04em; text-wrap: balance; }
.landing .screen .hint { color: var(--muted); font: 400 4.5cqw/1.4 var(--font); }
.landing .screen .key { display: grid; place-items: center; min-height: 16cqw; border-radius: var(--radius-pill); background: var(--on-yellow); color: #ffffff; font: 600 5.2cqw/1 var(--font); }
.landing .screen .quiet { margin-top: 4.6cqw; font: 600 4.6cqw/1 var(--font); text-align: center; }
.find .crowd { flex: 1; margin: 5cqw -5.6cqw 4.4cqw; }
.find .hint { margin-bottom: 4cqw; text-align: center; }
.screen.selfie { background: var(--black); }
.selfie img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 0; }
.selfie::after { content: ""; position: absolute; inset: 62% 0 0; background: linear-gradient(transparent, var(--black) 78%); }
.landing .screen.selfie .big { z-index: 1; margin: auto 0 5cqw; color: #ffffff; font-size: 8.4cqw; text-align: center; }
.found .hint { margin-top: 3cqw; }
.mine { display: grid; grid-template-columns: 1fr 1fr; gap: 0.9cqw; margin: 5cqw -5.6cqw 0; }
.mine .in-crowd { grid-column: 1 / -1; background: var(--crowd) 62.5% 38% / 454% auto; }
.landing .screen.found .key { position: absolute; inset: auto 4cqw 5cqw; }
@media (max-width: 1000px) { .beside, .promise { grid-template-columns: minmax(0, 1fr); } .beside > *, .promise > * { max-width: 40rem; } }
@media (max-width: 760px) {
  .phones { grid-template-columns: repeat(3, 74vw); justify-content: start; gap: 16px; margin-inline: calc(-1 * var(--pad)); padding-inline: var(--pad); overflow-x: auto; scroll-snap-type: x proximity; scroll-padding-inline: var(--pad); scrollbar-width: none; }
  .phone { scroll-snap-align: start; }
}
`;

const END_CSS = `
.promise p { font: 500 clamp(18px, 1.5vw, 22px)/1.45 var(--font); }
.promise .more { margin-top: 16px; }
.price { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr); grid-template-rows: repeat(3, auto); column-gap: clamp(28px, 3.4vw, 60px); }
.price > div:first-child { grid-row: 1 / -1; align-self: end; }
.price .more { margin-top: 20px; }
.plan { display: grid; grid-row: span 3; grid-template-rows: subgrid; justify-items: start; padding-top: 24px; border-top: 3px solid var(--fg); }
.plan p:not(.plan-price) { max-width: 24rem; margin: 18px 0 26px; color: var(--muted); }
.plan .plan-price { color: var(--fg); font: 700 clamp(64px, 8vw, 132px)/0.9 var(--font-head); letter-spacing: -0.04em; }
.plan-price small { display: block; margin-top: 10px; font: 600 20px/1.2 var(--font); letter-spacing: 0; }
.price.three-plans { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: repeat(4, auto); }
.price.three-plans > div:first-child { grid-area: 1 / 1 / auto / -1; margin-bottom: clamp(40px, 5vw, 80px); }
.landing main > .closing { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: 28px 40px; padding-block: clamp(56px, 6vw, 96px); }
.landing main > .closing:has(.crowd) { padding-bottom: 0; }
.closing .crowd { flex: none; width: calc(100% + 2 * var(--pad)); height: clamp(240px, 26vw, 420px); margin-inline: calc(-1 * var(--pad)); transform: scaleX(-1); }
@media (max-width: 1000px) {
  .price { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: none; }
  .price > div:first-child { grid-area: auto / 1 / auto / -1; margin-bottom: 48px; }
}
@media (max-width: 860px) {
  .price.three-plans { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; }
  .three-plans .plan + .plan { margin-top: 48px; }
}
@media (max-width: 760px) {
  .price { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; }
  .plan + .plan { margin-top: 48px; }
}
`;

export const HOME_CSS = HERO_CSS + SHEET_CSS + GALLERY_CSS + END_CSS;
