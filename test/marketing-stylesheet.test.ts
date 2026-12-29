import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { servedStylesheet } from "../src";
import { MARKETING_CSS, MARKETING_STYLESHEET_URL } from "../src/pages/stylesheet";
import { TOKENS_CSS } from "../src/pages/tokens";
import { largeEvent } from "./large-event";

const MOST_SHARED_CSS = 108_000;

async function stylesheetsOf(path: string, cookie = ""): Promise<string[]> {
  const response = await exports.default.fetch(`http://localhost:8787${path}`, { headers: { cookie } });
  const page = await response.text();
  return Array.from(page.matchAll(/<link rel="stylesheet" href="([^"]+)"/g), (link) => link[1]!);
}

it.each(["/", "/pricing", "/organisers", "/feedback", "/privacy", "/terms"])("adds the marketing rules after the shared ones on %s", async (path) => {
  expect(await stylesheetsOf(path)).toEqual([servedStylesheet().url, MARKETING_STYLESHEET_URL]);
});

it("doesn't make guests or hosts wait for the marketing rules", async () => {
  const { id, token, guestCookie, hostCookie } = await largeEvent();
  expect(await stylesheetsOf(`/e/${token}`, guestCookie)).toEqual([servedStylesheet().url]);
  expect(await stylesheetsOf(`/host/events/${id}`, hostCookie)).toEqual([servedStylesheet().url]);
  expect(await stylesheetsOf("/login")).toEqual([servedStylesheet().url]);
  expect(servedStylesheet().css).not.toContain(".landing");
  expect(servedStylesheet().css).not.toContain(".on-yellow {");
  expect(MARKETING_CSS).toContain(".on-yellow {");
  expect(servedStylesheet().css.length).toBeLessThan(MOST_SHARED_CSS);
});

it("covers the hairline between sections, where the yellow behind the page showed at some screen scales", () => {
  expect(MARKETING_CSS).toContain(".landing main > section + section { box-shadow: 0 -1px var(--bg); }");
  expect(MARKETING_CSS).toContain(":is(.landing, .info) > footer { box-shadow: 0 -1px var(--bg), 0 1px var(--bg); }");
});

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function varsOf(css: string): Record<string, string> {
  return Object.fromEntries([...css.matchAll(/--([\w-]+): (#[0-9a-f]{6}|var\(--[\w-]+\))/g)].map(([, name = "", value = ""]) => [name, value]));
}

const TOKENS = varsOf([...TOKENS_CSS.matchAll(/^:root \{.*$/gm)].join("\n"));
const GROUNDS = { yellow: "#ffc81a", white: "#ffffff", black: "#0d0d0c" };

it.each(Object.entries(GROUNDS))("keeps every text on the %s ground at 4.5:1, in light and dark mode alike", (name, hex) => {
  const ground = { ...TOKENS, ...varsOf(new RegExp(`^\\.on-${name} \\{.*$`, "m").exec(MARKETING_CSS)?.[0] ?? "") };
  const color = (of: string): string => {
    const value = ground[of] ?? "";
    return value.startsWith("var(") ? color(value.slice(6, -1)) : value;
  };
  expect(color("bg")).toBe(hex);
  for (const [text, behind] of [["fg", "bg"], ["muted", "bg"], ["link", "bg"], ["accent-fg", "accent"]] as const) {
    expect(contrast(color(text), color(behind)), `${text} on ${behind}`).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(color("mark"), color("bg")), "the loop").toBeGreaterThanOrEqual(3);
});
