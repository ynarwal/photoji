import { ALUMNI_FONT_FACE, ALUMNI_FONT_STACK, ALBERT_FONT_FACE, ALBERT_FONT_STACK, BRICOLAGE_FALLBACK_FACE, BRICOLAGE_FONT_FACE, BRICOLAGE_FONT_STACK, EMAIL_FONT_STACK, JETBRAINS_MONO_FONT_FACE, JETBRAINS_MONO_FONT_STACK } from "../fonts";

const INK = "#1b1b1b";
const PRINT_WHITE = "#f8f8f8";
const MUTED_LIGHT = "#585858";
const LINE_LIGHT = "#e4e4e4";
const RADIUS_BUTTON = "999px";
const RADIUS_CONTROL = "16px";
const RADIUS_SHEET = "28px";

export const EMAIL = { page: PRINT_WHITE, card: "#ffffff", ink: INK, muted: MUTED_LIGHT, hairline: LINE_LIGHT, font: EMAIL_FONT_STACK, buttonRadius: RADIUS_BUTTON, boxRadius: RADIUS_CONTROL, cardRadius: RADIUS_SHEET } as const;
export const PAPER = { ground: "#fff", ink: INK, quiet: "#666666", rule: "#e4e5e8" } as const;

export const LIGHT_TOKENS = `color-scheme: light; --mark: var(--fg); --bg: #f8f8f8; --fg: #1b1b1b; --raised: #fdfdfd; --surface-2: #eeeeee; --surface-3: #ffffff; --muted: #585858; --faint: #666666; --dim: #929292; --line: var(--line-light); --accent-fg: #f8f8f8; --danger-text: #b23b1d; --live-ink: #035d57; --switch-on: var(--live-ink); --switch-key: var(--surface-3); --hairline: rgba(0, 0, 0, 0.08); --hairline-strong: rgba(0, 0, 0, 0.16); --track: rgba(0, 0, 0, 0.1); --material: rgba(248, 248, 248, 0.92); --toast-material: rgba(255, 255, 255, 0.92); --scrim: rgba(0, 0, 0, 0.4); --shadow-recess: inset 0 1px 3px rgba(0, 0, 0, 0.16), inset 0 -1px 0 rgba(255, 255, 255, 0.7); --shadow-key: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 1px 0 rgba(0, 0, 0, 0.14), 0 2px 3px rgba(0, 0, 0, 0.08); --shadow-1: 0 1px 1px rgba(0, 0, 0, 0.05), 0 2px 3px rgba(0, 0, 0, 0.04), 0 6px 12px rgba(0, 0, 0, 0.05); --shadow-2: 0 1px 1px rgba(0, 0, 0, 0.04), 0 3px 5px rgba(0, 0, 0, 0.05), 0 12px 20px rgba(0, 0, 0, 0.06), 0 32px 48px rgba(0, 0, 0, 0.07); --shadow-3: var(--shadow-2); --shadow-add: inset 0 0 0 1px rgba(11, 9, 3, 0.16), 0 1px 1px rgba(0, 0, 0, 0.04), 0 3px 5px rgba(0, 0, 0, 0.05), 0 12px 20px rgba(0, 0, 0, 0.06); --shadow-sheet: 0 -1px 0 rgba(0, 0, 0, 0.08), 0 -20px 60px -20px rgba(0, 0, 0, 0.2);`;

export const TOKENS_CSS = `
${ALBERT_FONT_FACE}
${ALUMNI_FONT_FACE}
${BRICOLAGE_FONT_FACE}
${BRICOLAGE_FALLBACK_FACE}
${JETBRAINS_MONO_FONT_FACE}
:root { color-scheme: dark; --mark: var(--yellow); --bg: #0f0f0f; --fg: #e8e8e8; --raised: #1f1f1f; --surface-2: #282828; --surface-3: #3a3a3a; --muted: #b4b4b4; --faint: #989898; --dim: #5c5c5c; --line: var(--line-dark); --accent: var(--fg); --accent-fg: var(--bg); --link: var(--fg); --danger-text: #f37e61; --live-ink: #8ed3cc; --switch-on: var(--live); --switch-key: var(--muted); --hairline: rgba(255, 255, 255, 0.12); --hairline-strong: rgba(255, 255, 255, 0.2); --track: rgba(255, 255, 255, 0.12); --material: rgba(15, 15, 15, 0.92); --toast-material: rgba(58, 58, 58, 0.92); --scrim: rgba(0, 0, 0, 0.62); --shadow-recess: inset 0 1px 3px rgba(0, 0, 0, 0.6); --shadow-key: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 0 rgba(0, 0, 0, 0.56), 0 2px 3px rgba(0, 0, 0, 0.32); --shadow-1: 0 0 0 0.5px rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.2), 0 2px 3px rgba(0, 0, 0, 0.16), 0 6px 12px rgba(0, 0, 0, 0.2); --shadow-2: 0 0 0 0.5px rgba(255, 255, 255, 0.08), 0 1px 1px rgba(0, 0, 0, 0.16), 0 3px 5px rgba(0, 0, 0, 0.2), 0 12px 20px rgba(0, 0, 0, 0.24), 0 32px 48px rgba(0, 0, 0, 0.28); --shadow-3: var(--shadow-2); --shadow-add: inset 0 0 0 1px rgba(11, 9, 3, 0.16), 0 1px 1px rgba(0, 0, 0, 0.16), 0 3px 5px rgba(0, 0, 0, 0.2), 0 12px 20px rgba(0, 0, 0, 0.24); --shadow-sheet: 0 -1px 0 rgba(255, 255, 255, 0.12), 0 -20px 60px -20px rgba(0, 0, 0, 0.8); }
@media (prefers-color-scheme: light) { :root { ${LIGHT_TOKENS} } }
:root { --yellow: #ffc81a; --on-yellow: #141310; --black: #0d0d0c; --live: #0fb6ac; --photo-ground: #000000; --body-black: #0f0f0f; --body-raised: #1f1f1f; --counter-black: #000000; --print-white: ${PRINT_WHITE}; --ink: ${INK}; --muted-dark: #b4b4b4; --muted-light: ${MUTED_LIGHT}; --line-dark: #303030; --line-light: ${LINE_LIGHT}; --void-red: #f37e61; --font: ${ALBERT_FONT_STACK}; --font-display: ${ALUMNI_FONT_STACK}; --font-head: ${BRICOLAGE_FONT_STACK}; --mono: ${JETBRAINS_MONO_FONT_STACK}; --ease: cubic-bezier(0.2, 0.8, 0.2, 1); --ease-sheet: cubic-bezier(0.32, 0.72, 0, 1); --dur-fast: 160ms; --dur-base: 260ms; --dur-sheet: 420ms; --dur-slow: 560ms; --dur-develop: 900ms; --space-xs: 4px; --space-sm: 8px; --space-md: 16px; --space-lg: 24px; --space-xl: 32px; --radius-button: ${RADIUS_BUTTON}; --radius-control: ${RADIUS_CONTROL}; --radius-sheet: ${RADIUS_SHEET}; --radius-mark: 4px; --radius-pill: 999px; --column: 40rem; --photos: 75rem; }
@media (prefers-reduced-motion: reduce) { :root { --dur-base: 120ms; --dur-sheet: 160ms; --dur-slow: 160ms; --dur-develop: 200ms; } }
@media (prefers-contrast: more) { :root { --muted: var(--fg); --faint: var(--fg); --muted-dark: var(--print-white); --muted-light: var(--ink); --line-dark: #989898; --line-light: #666666; } }`;
