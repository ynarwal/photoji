import { describe, expect, it } from "vitest";
import { SHARE_ORIGIN, homeLink, wordmark } from "../src/core/html";
import { SHARED_CSS } from "../src/pages/styles";

const asRead = (markup: string) => markup.replace(/<svg[^>]*aria-hidden="true".*?<\/svg>/g, "").replace(/<[^>]+>/g, "");

describe("wordmark", () => {
  it("reads as our name, with a hand-drawn loop over the o that screen readers skip", () => {
    for (const markup of [wordmark(), homeLink()].map(String)) {
      expect(asRead(markup)).toBe("photoji");
      expect(markup).toContain('<span class="loop-o"><svg viewBox="0 0 24 26" aria-hidden="true"><path ');
    }
    expect(String(homeLink())).toMatch(/^<a class="wordmark" href="\/">/);
  });

  it("names the brand wherever the site is served from", () => {
    expect(new URL(SHARE_ORIGIN).hostname).toBe("localhost");
    expect(asRead(String(wordmark()))).toBe("photoji");
  });

  it("grows and shrinks with its text, and is yellow only on a dark ground", () => {
    expect(SHARED_CSS).toContain(".photoji { font: 700 1.45em/1 var(--font-head); letter-spacing: -0.04em; white-space: nowrap; }");
    expect(SHARED_CSS).toMatch(/\.loop-o svg \{[^}]*width: [\d.]+em; height: [\d.]+em;/);
    expect(SHARED_CSS).toContain(".loop-o path { fill: none; stroke: var(--mark);");
    expect(SHARED_CSS).toContain("@media (forced-colors: active) { .loop-o svg { display: none; } }");
    expect(SHARED_CSS).toContain(":root { color-scheme: dark; --mark: var(--yellow);");
    expect(SHARED_CSS).toContain(":root { color-scheme: light; --mark: var(--fg);");
  });
});
