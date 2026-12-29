import { safeHtml, type SafeHtml } from "./safe-html";

export const LOOP_O = safeHtml`M17 4.4C9 .4 2 6.4 2 13.6C2 20.4 7 24.6 12.8 24C19.5 23.4 22.8 18 22 11.8C21 4.6 14.5 .4 7.4 1.6`;

const NAME = safeHtml`<span class="photoji">ph<span class="loop-o"><svg viewBox="0 0 24 26" aria-hidden="true"><path d="${LOOP_O}"/></svg>o</span>toji</span>`;

export function wordmark(): SafeHtml {
  return safeHtml`<span class="wordmark">${NAME}</span>`;
}

export function homeLink(): SafeHtml {
  return safeHtml`<a class="wordmark" href="/">${NAME}</a>`;
}

export const WORDMARK_CSS = `
.photoji { font: 700 1.45em/1 var(--font-head); letter-spacing: -0.04em; white-space: nowrap; }
.loop-o { margin: 0 0.115em 0 0.065em; color: transparent; }
.loop-o svg { width: 0.6em; height: 0.65em; margin-right: -0.6em; vertical-align: -0.045em; overflow: visible; }
.loop-o path { fill: none; stroke: var(--mark); stroke-width: 5; stroke-linecap: round; }
@media (forced-colors: active) { .loop-o svg { display: none; } }
`;
