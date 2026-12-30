import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { isLongName } from "../src/features/print-kit/views";

const TOKEN = "c7".repeat(16);
const SESSION = "light-table-print";
let id = 0;

beforeAll(async () => {
  const event = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, wrapper) VALUES ('print@example.com', 'Maya and Tom', '2026-06-01', ?, ?, 'plum') RETURNING id")
    .bind(TOKEN, Date.now())
    .first<{ id: number }>();
  id = event!.id;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SESSION));
  const tokenHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'print@example.com', ?)").bind(tokenHash, Date.now() + 3600_000).run();
});

async function kit(layout: string): Promise<string> {
  const response = await exports.default.fetch(`https://example.com/host/events/${id}/cards?layout=${layout}`, { headers: { cookie: `session=${SESSION}` } });
  expect(response.status).toBe(200);
  return response.text();
}

it("sets the event's name in Bricolage on every sheet, smaller and on a third line when it is long, with room for its descenders", async () => {
  const page = await kit("tent");
  expect(page).toMatch(/\n\.face h2 \{[^}]*-webkit-line-clamp: 2; overflow: hidden;[^}]*font: 700 7cqw\/1\.04 var\(--font-head\);[^}]*margin: 0 -0\.5em -0\.14em; padding: 0 0\.5em 0\.14em;/);
  expect(page).toContain(".face h2.long { font-size: 5cqw; -webkit-line-clamp: 3; }");
  expect(page).toContain(".sheet.tent .face h2 { font-size: 4cqw; }\n.sheet.tent .face h2.long { font-size: 2.8cqw; }");
  expect(page).toContain(".sheet.a4 .face h2 { font-size: 10.4cqw; line-height: 1; }\n.sheet.a4 .face h2.long { font-size: 6.2cqw; }");
});

it("counts a name as long when it has many letters, or one word too long for a line of the sign", () => {
  expect(isLongName("Harbour half marathon")).toBe(false);
  expect(isLongName("x".repeat(16) + " " + "y".repeat(15))).toBe(false);
  expect(isLongName("x".repeat(16) + " " + "y".repeat(16))).toBe(true);
  expect(isLongName("Ada Featherstonehaugh")).toBe(true);
});

it("puts the date under the name and the link's host part in the small print grey", async () => {
  const page = await kit("a6");
  expect(page).toContain(".face .when { font-size: 3.2cqw; color: #666666; }");
  expect(page.indexOf("</h2>")).toBeLessThan(page.indexOf('<p class="when">'));
  expect(page).toContain(".face .url .origin { color: #666666; }");
  expect(page).toContain(`<span class="origin">localhost:8787</span>/e/${TOKEN.slice(0, 6)}…`);
});

it("prints the sign's heading in ink on white with no coloured stripe, whatever colour the event was once given", async () => {
  const page = await kit("a4");
  expect(page).toMatch(/\.sheet\.a4 \.band \{[^}]*background: #fff; color: #1b1b1b;/);
  expect(page).not.toContain("#1f4fd8");
  expect(page).not.toContain("#6d2f7a");
});
