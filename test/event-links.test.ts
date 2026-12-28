import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { toHex } from "../src/core/event";

const ORIGIN = "https://example.com";
const HOST = "event-links@example.com";
const TOKEN = "7a".repeat(16);
const LINK = `${SITE_ORIGIN}/e/${TOKEN}`;
const KEY_ID = "0123456789abcdef".repeat(2);
const GUEST = `guest_name=Ann; guest_id_${TOKEN}=event-links-guest`;
const SESSION = "event-links-session";
const HOST_COOKIE = `session=${SESSION}; guest_name=Host`;
let id = 0;

const SOURCE = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });

async function page(path: string, cookie: string): Promise<string> {
  const response = await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } });
  expect(response.headers.get("content-type")).toMatch(/^text\/html/);
  return response.text();
}

const set = (settings: string) => env.DB.prepare(`UPDATE events SET ${settings} WHERE id = ?`).bind(id).run();
const head = (html: string) => html.slice(0, html.indexOf("</head>"));
const keepsTheKey = (html: string) => head(html).includes('localStorage.setItem("face-key-link-"');
const qrLinks = (html: string) => [...html.matchAll(/data-qr-link="([^"]*)"/g)].map((match) => match[1]);
const linksTag = (html: string) => /<script[^>]*id="event-links"[^>]*>/.exec(html)?.[0] ?? "";

beforeAll(async () => {
  const hash = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SESSION))));
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + 3600_000).run();
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, faces_enabled, face_key_id, plan) VALUES (?, 'Links', '2026-06-01', ?, ?, 1, ?, 'guests_100') RETURNING id",
  )
    .bind(HOST, TOKEN, Date.now(), KEY_ID)
    .first<{ id: number }>();
  id = row!.id;
});

describe("the pages a full link can open keep its key", () => {
  it("on the event page, the slideshow and its QR codes", async () => {
    const guest = await page(`/e/${TOKEN}`, GUEST);
    const slideshow = await page(`/e/${TOKEN}/slideshow`, GUEST);
    for (const html of [guest, slideshow]) {
      expect(keepsTheKey(html)).toBe(true);
      expect(linksTag(html)).toContain(`data-key-id="${KEY_ID}"`);
      expect(linksTag(html)).toContain(`data-token="${TOKEN}"`);
      expect(linksTag(html)).not.toContain("data-makes-key");
    }
    expect(qrLinks(slideshow)).toEqual([LINK, LINK, LINK]);
  });

  it("on the page that asks for a password, before the guest is let in", async () => {
    await set("password_hash = 'aa', password_salt = 'bb'");
    const html = await page(`/e/${TOKEN}`, "");
    await set("password_hash = NULL, password_salt = NULL");
    expect(html).toContain('type="password"');
    expect(keepsTheKey(html)).toBe(true);
  });

  it("on the page that waits for the reveal, whose QR code gets it too", async () => {
    await set(`reveal_mode = 'at', reveal_at = ${Date.now() + 3600_000}`);
    const html = await page(`/e/${TOKEN}/slideshow`, GUEST);
    await set("reveal_mode = 'now', reveal_at = NULL");
    expect(keepsTheKey(html)).toBe(true);
    expect(qrLinks(html)).toEqual([LINK]);
    expect(linksTag(html)).toContain(`data-key-id="${KEY_ID}"`);
  });
});

describe("the pages that hand out the link", () => {
  it("mark every QR code and copied link on the host's page for the browser to finish, and say when it can't", async () => {
    const html = await page(`/host/events/${id}`, HOST_COOKIE);
    expect(qrLinks(html)).toEqual([LINK, `${LINK}/slideshow`]);
    expect(linksTag(html)).toContain(`data-key-id="${KEY_ID}"`);
    expect(linksTag(html)).toContain("data-makes-key");
    expect(html).toMatch(/<div id="missing-key"[^>]*hidden/);
  });

  it.each([["a6", 1], ["tent", 2], ["a4", 1]])("mark the QR code on each side of the %s card", async (layout, sides) => {
    const html = await page(`/host/events/${id}/cards?layout=${layout}`, HOST_COOKIE);
    expect(qrLinks(html)).toEqual(Array(sides).fill(LINK));
    expect(linksTag(html)).toContain(`data-key-id="${KEY_ID}"`);
  });

  it("mark the QR code a host shows guests on the event page", async () => {
    expect(qrLinks(await page(`/e/${TOKEN}`, HOST_COOKIE))).toEqual([LINK]);
  });
});

it("one file draws every QR code, so the browser's copy looks like the server's", () => {
  const drawers = Object.entries(SOURCE).filter(([, source]) => source.includes('from "qrcode-generator"'));
  expect(drawers.map(([path]) => path)).toEqual(["../src/core/qr.ts"]);
});
