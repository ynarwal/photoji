import { LIGHT_TOKENS } from "./tokens";

const GROUNDS_CSS = `
.on-yellow { --bg: var(--yellow); --fg: var(--on-yellow); --muted: var(--on-yellow); --hairline-strong: var(--on-yellow); --accent: var(--on-yellow); --accent-fg: #ffffff; --link: var(--fg); --mark: var(--fg); background: var(--bg); color: var(--fg); }
.on-white { --bg: #ffffff; --fg: var(--on-yellow); --muted: var(--muted-light); --hairline-strong: rgba(0, 0, 0, 0.16); --accent: var(--on-yellow); --accent-fg: #ffffff; --link: var(--fg); --mark: var(--fg); background: var(--bg); color: var(--fg); }
.on-black { --bg: var(--black); --fg: #ffffff; --muted: var(--muted-dark); --hairline-strong: rgba(255, 255, 255, 0.2); --accent: var(--yellow); --accent-fg: var(--on-yellow); --link: var(--fg); --mark: var(--yellow); background: var(--bg); color: var(--fg); }
@media (prefers-contrast: more) { :is(.on-yellow, .on-white, .on-black) { --muted: var(--fg); } }
`;

const FRAME_CSS = `
:is(.landing, .info) .brand { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 var(--space-md); min-height: 72px; }
.brand nav { display: flex; gap: clamp(8px, 1vw, 12px); margin-right: -10px; }
.brand nav a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 10px; border-radius: var(--radius-pill); color: var(--fg); font: 600 17px/1 var(--font); text-decoration: none; white-space: nowrap; }
.brand nav a[aria-current] { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 6px; }
@media (hover: hover) { .brand nav a:hover { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 6px; } }
.brand nav a:focus-visible { outline: 2px solid var(--fg); outline-offset: 0; }
:is(.landing, .info) :is(.brand, footer) .wordmark { font-size: 21px; }
@media (max-width: 760px) { .brand .how-link { display: none; } }
@media (max-width: 350px) { .brand nav { margin-right: -5px; } .brand nav a { padding: 0 5px; } }
:is(.landing, .info) > footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-md) var(--space-xl); padding: 40px var(--pad) calc(40px + env(safe-area-inset-bottom)); }
:is(.landing, .info) > footer { box-shadow: 0 -1px var(--bg), 0 1px var(--bg); }
:is(.landing, .info) > footer nav { display: flex; flex-wrap: wrap; gap: 0 24px; }
:is(.landing, .info) > footer nav a { display: inline-flex; align-items: center; min-height: 44px; color: var(--muted); font: 500 16px/1 var(--font); text-decoration: none; }
:is(.landing, .info) > footer nav a[aria-current] { color: var(--fg); }
@media (hover: hover) { :is(.landing, .info) > footer nav a:hover { color: var(--fg); text-decoration: underline; text-underline-offset: 5px; } }
:is(.landing, .info) > footer a:focus-visible { outline: 2px solid var(--fg); outline-offset: 4px; }
:is(.landing, .info) > footer small { flex-basis: 100%; color: var(--muted); font: 400 15px/1.5 var(--font); }
`;

const PAGE_CSS = `
:root:has(body.landing) { color-scheme: light; background: var(--yellow); }
body.landing { ${LIGHT_TOKENS} --accent: var(--fg); --link: var(--fg); --pad: max(clamp(20px, 2.6vw, 44px), calc((100vw - 1840px) / 2)); --section: clamp(72px, 9vw, 148px); max-width: none; padding: 0; overflow-wrap: break-word; background: var(--yellow); font-size: 18px; letter-spacing: normal; }
.landing > .band { padding: env(safe-area-inset-top) var(--pad) 0; }
.landing main > section { padding: var(--section) var(--pad); }
.landing main > section + section { box-shadow: 0 -1px var(--bg); }
.landing :is(h1, h2, h3) { margin: 0; color: var(--fg); font: 700 26px/1.1 var(--font-head); letter-spacing: -0.02em; text-transform: none; text-wrap: balance; }
.landing :is(h1, h2) { font-size: clamp(42px, 6.4vw, 108px); line-height: 0.93; letter-spacing: -0.036em; white-space: pre-line; }
.landing .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
:where(.landing main) p { margin: 0; text-wrap: pretty; }
.landing ::selection { background: var(--on-yellow); color: var(--yellow); }
.landing a.cta { display: inline-flex; align-items: center; justify-content: center; min-height: 56px; padding: 0 28px; border-radius: var(--radius-pill); background: var(--accent); color: var(--accent-fg); font: 600 18px/1 var(--font); text-decoration: none; white-space: nowrap; }
.landing a.cta.yellow { background: var(--yellow); color: var(--on-yellow); }
@media (hover: hover) { .landing a.cta:hover { background: color-mix(in srgb, var(--accent) 84%, var(--bg)); } .landing a.cta.yellow:hover { background: color-mix(in srgb, var(--yellow) 84%, var(--on-yellow)); } }
.landing a.cta:focus-visible { outline: 3px solid var(--fg); outline-offset: 3px; }
@media (prefers-reduced-motion: no-preference) { .landing a.cta { transition: transform var(--dur-fast) var(--ease), background-color var(--dur-fast) var(--ease); } .landing a.cta:active { transform: scale(0.97); } }
.landing a.more { display: inline-flex; align-items: center; min-height: 44px; color: var(--fg); font: 600 18px/1.3 var(--font); text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 5px; }
.landing a.more:focus-visible { outline: 2px solid var(--fg); outline-offset: 3px; }
@media (max-width: 760px) { .landing main > section { padding-block: 72px; } }
`;

export const SITE_CSS = GROUNDS_CSS + FRAME_CSS + PAGE_CSS;
