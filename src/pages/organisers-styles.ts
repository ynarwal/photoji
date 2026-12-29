import { PACK_PICKER_CSS } from "../features/plans";

export const ORGANISERS_CSS = `${PACK_PICKER_CSS}
.landing main > .org-top { padding: clamp(16px, 2.4vw, 40px) 0 0; }
.landing .org-top .beside { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); padding: 0 var(--pad) clamp(28px, 3vw, 48px); }
.org-top h1 { font-size: clamp(40px, 5.8vw, 112px); }
.org-top .beside p { color: var(--fg); font: 500 clamp(18px, 1.4vw, 22px)/1.42 var(--font); }
.org-top .cta { margin-top: 24px; }
.org-top .example { padding: 16px var(--pad) 28px; background: var(--black); color: var(--muted-dark); font-size: 16px; }
.organisers h2 { font-size: clamp(40px, 5vw, 88px); }
.organisers .cta { flex: none; }
.ways { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 clamp(28px, 5vw, 88px); margin-top: clamp(40px, 4.4vw, 72px); }
.way { display: grid; grid-row: span 5; grid-template-rows: subgrid; border-top: 3px solid var(--fg); }
.way h3 { padding: 20px 0 24px; font-size: clamp(26px, 2.4vw, 38px); }
.way dl { display: grid; grid-row: span 4; grid-template-rows: subgrid; margin: 0; }
.way dl div { display: grid; grid-template-columns: minmax(0, 11rem) minmax(0, 1fr); align-content: start; gap: 4px 20px; padding: 18px 0; border-top: 1px solid var(--hairline-strong); }
.way dt { color: var(--fg); font-weight: 600; }
.way dd { max-width: 30rem; margin: 0; color: var(--muted); text-wrap: pretty; }
.photographer .after { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px clamp(28px, 5vw, 88px); margin-top: clamp(32px, 3vw, 48px); }
.photographer .after p { max-width: 34rem; }
.privacy .intro { margin-top: 24px; color: var(--muted); }
.answers { margin: clamp(40px, 4.4vw, 72px) 0 0; }
.answers div { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 10px clamp(28px, 5vw, 88px); padding: clamp(24px, 2.2vw, 36px) 0; border-top: 1px solid var(--hairline-strong); }
.answers dt { color: var(--fg); font: 700 clamp(26px, 3vw, 50px)/1.05 var(--font-head); letter-spacing: -0.03em; text-indent: -0.36em; padding-left: 0.36em; text-wrap: balance; }
.answers dd { max-width: 38rem; margin: 0; color: var(--muted); text-wrap: pretty; }
.privacy .more { margin-top: 20px; }
.organisers :is(.permission, .start) { align-items: start; }
.permission p { font: 500 clamp(18px, 1.5vw, 22px)/1.45 var(--font); }
.permission p + p { margin-top: 18px; }
.landing main > .company { grid-template-rows: auto 1fr; row-gap: clamp(40px, 4vw, 64px); }
.offer { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 56px clamp(28px, 5vw, 88px); }
.offer-words > p { max-width: 36rem; margin-top: 24px; color: var(--muted); }
.offer .terms { margin-top: 20px; color: var(--muted); font-size: 15px; line-height: 1.5; }
.company-site { max-width: 36rem; padding-top: 24px; border-top: 1px solid var(--hairline-strong); }
.company-site p { margin-top: 12px; color: var(--muted); }
.company-site .cta { margin-top: 24px; }
.packs a.more { margin-top: 12px; }
.organisers .picker { width: 100%; max-width: 520px; justify-self: end; }
.organisers .picker .count-slider, .organisers .picker fieldset { margin-top: 0; }
.organisers .picker .stepper output { font: 700 40px/1 var(--font-head); }
.organisers .picker .quote b { font: 700 clamp(56px, 5.4vw, 84px)/1 var(--font-head); letter-spacing: -0.04em; }
.organisers .picker button[type="submit"] { width: auto; min-width: 180px; min-height: 56px; margin: 0; padding: 0 28px; border-radius: var(--radius-pill); font: 600 18px/1 var(--font); }
.start p { max-width: 36rem; font: 500 clamp(18px, 1.5vw, 22px)/1.45 var(--font); }
.start .ways-in { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 28px; margin-top: 24px; }
@media (max-width: 1000px) {
  .landing .org-top .beside { grid-template-columns: minmax(0, 1fr); }
  .way dl div { grid-template-columns: minmax(0, 1fr); }
  .offer { grid-template-columns: minmax(0, 1fr); }
  .landing main > .company { row-gap: 56px; }
  .company-site { max-width: none; }
  .company-site p { max-width: 36rem; }
  .organisers .picker { justify-self: start; }
}
@media (max-width: 760px) {
  .org-top .cta { width: 100%; }
  .ways, .photographer .after, .answers div { grid-template-columns: minmax(0, 1fr); }
  .way + .way { margin-top: 40px; }
  .organisers .picker { max-width: none; }
}
`;
