import { PACK_PICKER_CSS } from "../features/plans";
import { FAN_CSS } from "./event-fan-styles";

export const ORGANISERS_CSS = `${PACK_PICKER_CSS}${FAN_CSS}
.landing main > .org-top { padding-top: clamp(24px, 4vw, 64px); }
.landing .org-top { grid-template-columns: minmax(0, 2.4fr) minmax(0, 1fr); }
.org-top h1 { font-size: clamp(42px, 5.5vw, 100px); }
.org-top p { font: 500 clamp(18px, 1.5vw, 22px)/1.45 var(--font); }
.offer { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; gap: 56px clamp(28px, 5vw, 88px); overflow-x: clip; }
.offer.flip .offer-words { order: 2; }
.offer h2 { font-size: clamp(38px, 4.8vw, 80px); }
.offer-words > p { max-width: 34rem; margin-top: 24px; color: var(--muted); }
.offer-words > .terms { margin-top: 20px; font-size: 15px; line-height: 1.5; }
.offer .cta { margin-top: 32px; }
.organisers .picker { max-width: 460px; }
.organisers .picker .stepper output { font: 700 40px/1 var(--font-head); }
.organisers .picker .quote b { font: 700 44px/1.1 var(--font-head); letter-spacing: -0.03em; }
.organisers .picker button[type="submit"] { width: auto; min-width: 180px; min-height: 56px; margin: 0; padding: 0 28px; border-radius: var(--radius-pill); font: 600 18px/1 var(--font); }
.organisers .looks { min-width: 0; margin: 28px 0 0; padding: 0; border: 0; }
.organisers .looks legend { margin: 0 0 var(--space-sm); padding: 0; color: var(--fg); font: 600 16px/1.4 var(--font); }
.organisers .looks label { position: relative; display: inline-flex; align-items: center; gap: 8px; min-height: 44px; margin: 0 8px 8px 0; padding: 0 16px 0 10px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-pill); color: var(--fg); font: 500 16px/1 var(--font); cursor: pointer; }
.organisers .looks input { position: absolute; inset: 0; width: 100%; height: 100%; min-height: 0; margin: 0; opacity: 0; cursor: pointer; }
.organisers .looks i { width: 22px; height: 22px; border-radius: 50%; }
.organisers .looks label:has(:checked) { border-color: transparent; box-shadow: 0 0 0 2px var(--fg); }
.organisers .looks label:has(:focus-visible) { outline: 2px solid var(--fg); outline-offset: 4px; }
.days dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 40px clamp(28px, 4vw, 72px); margin: clamp(40px, 5vw, 80px) 0 0; }
.days dt { color: var(--fg); font: 700 26px/1.1 var(--font-head); letter-spacing: -0.02em; }
.days dd { max-width: 25rem; margin: 10px 0 0; color: var(--muted); text-wrap: pretty; }
@media (max-width: 760px) {
  .landing .org-top, .offer, .days dl { grid-template-columns: minmax(0, 1fr); }
  .offer.flip .offer-words { order: 0; }
  .organisers .picker { max-width: none; }
}
`;
