export const STUDIO_CSS = `
.studio { max-width: 40rem; }
.studio section.card { padding: 20px; background: var(--raised); border-radius: var(--radius-control); box-shadow: var(--shadow-1); margin: 0 0 var(--space-md); }
.studio h2 { margin: 0 0 var(--space-sm); color: var(--fg); font: 600 20px/1.25 var(--font); text-wrap: balance; }
.studio p { margin: 0 0 var(--space-md); color: var(--muted); font: 400 15px/1.5 var(--font); text-wrap: pretty; overflow-wrap: anywhere; }
.studio .month { margin: 0 0 var(--space-md); color: var(--faint); font: 400 15px/1.4 var(--font); }
.studio .month b { color: var(--fg); font: 500 30px/1.1 var(--mono); font-variant-numeric: tabular-nums; }
.studio .included { margin: 0 0 var(--space-md); padding: 0; list-style: none; }
.studio .included li { padding: 12px 0; border-top: 1px solid var(--hairline); color: var(--fg); font: 400 15px/1.4 var(--font); text-wrap: pretty; }
.studio .kept { margin: 0; }
.studio .kept div { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-md); padding: 12px 0; border-top: 1px solid var(--hairline); color: var(--fg); font: 400 15px/1.4 var(--font); }
.studio .kept dt { min-width: 0; overflow-wrap: anywhere; }
.studio .kept dd { flex: none; margin: 0; color: var(--muted); font: 500 14px/1.5 var(--mono); font-variant-numeric: tabular-nums; }
.studio .small { margin: var(--space-md) 0 0; color: var(--faint); font-size: 13px; }
.studio form { margin: 0; }
.studio .refund { margin-top: var(--space-md); padding-top: var(--space-md); border-top: 1px solid var(--hairline); }
.studio .refund .small { margin: 0 0 var(--space-sm); }
.studio button[type="submit"], .studio .manage { width: 100%; min-height: 52px; margin: 0; border-radius: var(--radius-button); font: 600 17px/1.2 var(--font); }
.studio .manage { display: flex; align-items: center; justify-content: center; box-sizing: border-box; padding: 0 16px; border: 1px solid var(--fg); text-align: center; background: var(--fg); color: var(--bg); text-decoration: none; }
.studio .manage.quiet { background: var(--raised); color: var(--fg); border-color: var(--hairline); box-shadow: var(--shadow-key); }
`;
