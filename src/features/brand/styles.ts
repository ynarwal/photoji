export const BRAND_CSS = `
.intro { max-width: 34rem; margin: 0 0 var(--space-lg); color: var(--muted); font: 400 17px/1.5 var(--font); text-wrap: pretty; }
#brand-notice { margin: 0 0 var(--space-lg); padding: 14px var(--space-md); border-radius: var(--radius-control); background: var(--surface-2); color: var(--fg); font: 600 15px/1.4 var(--font); }
.previews { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 0 0 var(--space-lg); }
.preview { min-width: 0; }
.preview figcaption { margin-top: var(--space-sm); color: var(--faint); font: 400 13px/1.5 var(--font); text-align: center; }
.preview .screen { display: flex; flex-direction: column; overflow: hidden; border-radius: var(--radius-control); background: var(--bg); color: var(--fg); box-shadow: 0 0 0 1px var(--hairline-strong); }
.preview .top { padding: 10px 12px 0; border-top: 4px solid var(--preview-line); }
.preview .top img { display: block; width: auto; height: auto; max-width: 80%; max-height: 28px; margin: 0 0 var(--space-xs); border-radius: var(--radius-mark); }
.preview small { display: block; color: var(--muted); font: 400 11px/1.4 var(--font); overflow-wrap: anywhere; }
.preview .from strong { color: var(--fg); font: 700 16px/1.15 var(--font-head); letter-spacing: -0.02em; }
.preview .top img:not([hidden]) + .from strong { font: 600 11px/1.4 var(--font); letter-spacing: 0; }
.preview .top .shown-website { color: var(--fg); text-decoration: underline; text-underline-offset: 2px; }
.preview .top b { display: block; margin-top: 6px; font: 600 13px/1.3 var(--font); }
.preview .find { padding: 14px 12px 12px; }
.preview .find b { display: block; font: 700 clamp(28px, 8.6vw, 36px)/0.92 var(--font-head); letter-spacing: -0.04em; }
.preview .find img { display: block; width: calc(100% + 24px); max-width: none; height: 96px; margin: 10px -12px 12px; object-fit: cover; object-position: 38% 0; }
.preview .find em { display: block; padding: 12px 8px; border-radius: var(--radius-button); background: var(--accent); color: var(--accent-fg); font: 600 14px/1.2 var(--font); text-align: center; }
.field { margin: 0 0 var(--space-lg); }
.field label:not(.remove) { margin: 0; color: var(--fg); font: 600 15px/1.4 var(--font); }
.field .note { margin: 2px 0 0; color: var(--muted); font: 400 13px/1.5 var(--font); }
.field .field-error { margin: var(--space-sm) 0 0; color: var(--danger-text); font: 400 14px/1.4 var(--font); }
.field [aria-invalid="true"] { border-color: var(--danger-text); }
.field label.remove { display: flex; align-items: center; gap: var(--space-sm); min-height: 44px; margin: 0; color: var(--fg); font: 400 15px/1.4 var(--font); cursor: pointer; }
.field label.remove input { flex: none; width: 20px; height: 20px; min-height: 0; margin: 0; padding: 0; accent-color: var(--fg); }
#logo-now { display: block; width: auto; height: auto; max-width: min(240px, 100%); max-height: 96px; margin: var(--space-md) 0 0; border-radius: var(--radius-mark); box-shadow: 0 0 0 1px var(--hairline); }
#logo-pick { padding-inline: 0; color: var(--muted); }
#logo-pick::file-selector-button { min-height: 44px; margin-right: 12px; padding: 0 16px; border: 1px solid var(--hairline-strong); border-radius: var(--radius-button); background: var(--raised); color: var(--fg); font: 600 15px/1 var(--font); cursor: pointer; }
.colour-row { display: flex; align-items: center; gap: 12px; margin-top: var(--space-sm); }
.colour-row input[type="color"] { flex: none; width: 88px; min-height: 52px; height: 52px; margin: 0; padding: 4px; cursor: pointer; }
.colour-row button { width: auto; min-height: 44px; margin: 0; padding: 0 16px; font: 600 14px/1 var(--font); }
#colour-note:empty { display: none; }
#colour-note { margin-top: var(--space-sm); }
#brand-save { width: 100%; min-height: 52px; margin: 0; font: 600 17px/1 var(--font); }
.remove-brand { margin-top: var(--space-lg); }
.remove-brand summary { color: var(--muted); font: 400 15px/1.4 var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-underline-offset: 3px; cursor: pointer; }
.remove-brand summary:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
.remove-brand .note { margin: 0 0 var(--space-sm); color: var(--muted); font: 400 13px/1.5 var(--font); }
.remove-brand button { width: auto; min-height: 44px; margin: 0; padding: 0 18px; }
@media (min-width: 800px) {
  body.host.brand { --pad: max(var(--space-md), calc((100% - 58rem) / 2)); }
  .columns { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 27rem); gap: var(--space-xl); align-items: start; }
  .previews { grid-column: 2; grid-row: 1; position: sticky; top: var(--space-md); margin: 0; }
  .columns > :not(.previews) { grid-column: 1; grid-row: 1; }
  #brand-save { width: auto; min-width: 160px; }
}
`;
