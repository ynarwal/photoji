const PLANS_CSS = `
.landing .price-plans { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin: 40px 0 0; padding: 0; list-style: none; }
.price-plans li { padding: 28px; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }
.price-plans .paid-plan { --fg: #e8e8e8; --muted: var(--muted-dark); background: var(--body-black); }
@media (prefers-color-scheme: dark) { .price-plans .paid-plan { background: var(--surface-2); } }
.price-plans p { margin: 8px 0 0; color: var(--muted); font: 400 15px/1.5 var(--font); text-wrap: pretty; }
.price-plans .plan-price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin: 0; color: var(--fg); font: 500 clamp(44px, 5vw, 64px)/1 var(--mono); letter-spacing: -0.04em; font-variant-numeric: tabular-nums; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
.price-plans .plan-price span { color: var(--muted); font: 400 20px/1 var(--font); letter-spacing: 0; }
.price-plans .plan-room { margin-top: 24px; color: var(--fg); font: 600 17px/1.4 var(--font); }
@media (max-width: 599px) {
  .landing .price-plans { grid-template-columns: minmax(0, 1fr); }
  .price-plans li { padding: 24px 20px; }
  .price-plans .plan-room { margin-top: 16px; }
}
`;

const TOP_CSS = `
.landing main > .price-top { margin-top: 40px; }
.price-top h1 { margin: 0; color: var(--fg); font: 200 clamp(48px, 5.2vw, 76px)/1 var(--font-display); letter-spacing: normal; text-transform: none; white-space: pre-line; }
.price-top .start { display: flex; align-items: center; gap: 10px 20px; flex-wrap: wrap; margin-top: 28px; }
.price-top .start a.cta { min-height: 52px; padding: 0 24px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 17px/1 var(--font); }
.price-top .start a.cta:hover { background: color-mix(in srgb, var(--accent) 88%, var(--bg)); }
.price-top .start a.cta:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.price-top .start p { margin: 0; color: var(--muted); font: 400 15px/1.4 var(--font); }
.price-top .start p span { display: inline-block; }
@media (max-width: 899px) {
  .landing main > .price-top { margin-top: 12px; }
  .price-top h1 { font-size: clamp(42px, 12vw, 64px); }
  .price-top .start a.cta { width: 100%; }
}
`;

const INCLUDES_CSS = `
.price-includes .panels { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); gap: 24px; margin-top: 48px; }
.price-includes .panels > div { padding: 32px; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }
.price-includes .panels > .paid-events { --fg: #e8e8e8; --muted: var(--muted-dark); --hairline: rgba(255, 255, 255, 0.12); background: var(--body-black); }
@media (prefers-color-scheme: dark) { .price-includes .panels > .paid-events { background: var(--surface-2); } }
.price-includes h3 { max-width: none; margin: 0 0 20px; color: var(--fg); font: 300 34px/1.04 var(--font-display); }
.price-includes ul { margin: 0; padding: 0; list-style: none; }
.price-includes li { padding: 15px 0; border-top: 1px solid var(--hairline); color: var(--fg); font: 400 17px/1.4 var(--font); text-wrap: pretty; }
.price-includes li:last-child { padding-bottom: 0; }
.paid-events li { display: grid; grid-template-columns: 11rem minmax(0, 1fr); gap: 4px 16px; }
.paid-events b { font-weight: 600; }
.paid-events span { color: var(--muted); }
.price-includes .notes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px 48px; margin-top: 56px; }
.price-includes .notes p { margin: 0; color: var(--muted); font: 400 15px/1.6 var(--font); text-wrap: pretty; }
.price-includes .notes b { display: block; color: var(--fg); font-weight: 600; }
.price-offers .offer { display: flex; flex-direction: column; align-items: flex-start; padding: 28px; border-radius: var(--radius-control); background: var(--raised); box-shadow: var(--shadow-1); }
.landing .price-offers h2 { max-width: none; font: 300 34px/1.04 var(--font-display); }
.price-offers p { margin: 12px 0 0; color: var(--muted); font: 400 15px/1.6 var(--font); text-wrap: pretty; }
.price-offers .offer-price { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; color: var(--fg); font: 500 40px/1 var(--mono); letter-spacing: -0.03em; }
.price-offers .offer-price span { color: var(--muted); font: 400 17px/1 var(--font); letter-spacing: 0; }
.price-offers a { margin-top: auto; padding-top: 8px; }
@media (max-width: 899px) {
  .price-offers .offer-price { font-size: 30px; }
  .price-includes .panels, .price-includes .notes { grid-template-columns: minmax(0, 1fr); }
  .paid-events li { grid-template-columns: minmax(0, 1fr); }
  .price-includes .panels { margin-top: 32px; }
  .price-includes .panels > div { padding: 24px 20px; }
}
`;

export const PRICING_CSS = PLANS_CSS + TOP_CSS + INCLUDES_CSS;
