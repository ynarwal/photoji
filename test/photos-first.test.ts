import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { addedSince, foundTitle, isQuarter, newPhotosText, shouldLookAgain } from "../src/features/faces/client/_photos-im-in";
import { toHex } from "../src/core/event";

const ORIGIN = "https://example.com";
const HOST = "photos-first@example.com";
const SESSION = "photos-first-session";
const OPENING_SCRIPT = /<script data-photos="(true|false)">/;

type Setup = { justMe?: boolean; faces?: boolean; photos?: number; revealAt?: number };

beforeAll(async () => {
  const hash = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SESSION))));
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + 3600_000).run();
});

async function makeEvent({ justMe = true, faces = true, photos = 1, revealAt }: Setup): Promise<string> {
  const token = crypto.randomUUID().replaceAll("-", "");
  const event = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, just_me, faces_enabled, reveal_mode, reveal_at) VALUES (?, 'Lina and Omar', '2026-06-01', ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST, token, Date.now(), justMe ? 1 : 0, faces ? 1 : 0, revealAt ? "at" : "now", revealAt ?? null)
    .first<{ id: number }>();
  for (let n = 0; n < photos; n++) {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, 'Vera', 'image/jpeg', ?, 1)")
      .bind(crypto.randomUUID(), event!.id, Date.now() + n)
      .run();
  }
  return token;
}

async function pageOf(token: string, { cookie = "guest_name=Bob", query = "" } = {}): Promise<string> {
  const response = await exports.default.fetch(`${ORIGIN}/e/${token}${query}`, { headers: { cookie } });
  expect(response.status).toBe(200);
  return response.text();
}

const isPressed = (html: string, tab: RegExp) => /aria-pressed="(true|false)"/.exec(tab.exec(html)?.[0] ?? "")?.[1];
const FOUND_TAB = /<button[^>]*id="found-tab"[^>]*>/;
const GALLERY_TAB = /<button[^>]*data-album=""[^>]*>/;

describe("a guest's page where only the photographer adds photos", () => {
  it("opens on finding their own photos, ahead of the gallery", async () => {
    const html = await pageOf(await makeEvent({}));
    expect(html.indexOf('id="found-tab"')).toBeLessThan(html.indexOf('data-album=""'));
    expect(isPressed(html, FOUND_TAB)).toBe("true");
    expect(isPressed(html, GALLERY_TAB)).toBe("false");
    const opening = html.search(OPENING_SCRIPT);
    expect(opening).toBeGreaterThan(-1);
    expect(opening).toBeLessThan(html.indexOf('id="grid"'));
    expect(html).toContain("Find your photos");
    expect(html).toContain("The selfie never leaves your phone.");
    expect(html).toContain("Browse the gallery");
  });

  it("still has the gallery and its photos on the same page", async () => {
    const html = await pageOf(await makeEvent({ photos: 3 }));
    expect(html.match(/<button[^>]*class="open"/g)).toHaveLength(3);
  });

  it("has a skip link that goes to whichever heading or photo shows", async () => {
    const html = await pageOf(await makeEvent({}));
    const handler = /id="skip-link"[^>]*onclick="([^"]*)"/.exec(html)?.[1];
    expect(handler).toContain("#found h2,#grid button.open");
    expect(html).toMatch(/<div id="found-start" class="first">[\s\S]*?<h2 tabindex="-1">Find your photos<\/h2>/);
  });

  it("opens on the gallery while there are no photos to find", async () => {
    for (const setup of [{ photos: 0 }, { photos: 1, revealAt: Date.now() + 3600_000 }]) {
      const html = await pageOf(await makeEvent(setup));
      expect(html.match(OPENING_SCRIPT)?.[1]).toBe("false");
      expect(isPressed(html, GALLERY_TAB)).toBe("true");
      expect(isPressed(html, FOUND_TAB)).toBe("false");
    }
  });

  it("is what the photographer sees in a preview, while their own page keeps the gallery first", async () => {
    const token = await makeEvent({});
    const cookie = `session=${SESSION}; guest_name=Vera`;
    expect(await pageOf(token, { cookie, query: "?preview=1" })).toMatch(OPENING_SCRIPT);
    const own = await pageOf(token, { cookie });
    expect(own).not.toMatch(OPENING_SCRIPT);
    expect(isPressed(own, GALLERY_TAB)).toBe("true");
  });
});

describe("every other event", () => {
  it("keeps the gallery first where guests add photos", async () => {
    const html = await pageOf(await makeEvent({ justMe: false }));
    expect(html).not.toMatch(OPENING_SCRIPT);
    expect(html.indexOf('id="found-tab"')).toBeGreaterThan(html.indexOf('data-album="mine"'));
    expect(isPressed(html, GALLERY_TAB)).toBe("true");
    expect(html).not.toContain("Find your photos");
  });

  it("keeps the gallery first with face search off", async () => {
    const html = await pageOf(await makeEvent({ faces: false }));
    expect(html).not.toMatch(OPENING_SCRIPT);
    expect(html).not.toContain('id="found-tab"');
    expect(isPressed(html, GALLERY_TAB)).toBe("true");
  });
});

describe("what the guest's own photos say", () => {
  it("counts the photos of them, while checking and after", () => {
    expect(foundTitle(0, "checking")).toBe("Looking for you…");
    expect(foundTitle(1, "checking")).toBe("You’re in 1 photo so far");
    expect(foundTitle(12, "done")).toBe("You’re in 12 photos");
    expect(foundTitle(0, "done")).toBe("No photos of you yet");
  });

  it("never says there are none after a check that didn't finish", () => {
    expect(foundTitle(0, "unfinished")).toBe("Not every photo is checked yet");
    expect(foundTitle(2, "unfinished")).toBe("You’re in 2 photos so far");
  });

  it("counts as new only the photos added since the phone last looked", () => {
    expect(addedSince(["e", "d", "c", "b"], ["c", "b"])).toEqual(["e", "d"]);
    expect(addedSince(["c", "b"], ["c", "b"])).toEqual([]);
    expect(addedSince(["c", "b", "a"], ["c"])).toEqual([]);
    expect(addedSince(["c", "b"], [])).toEqual([]);
    expect(newPhotosText(0)).toBe("");
    expect(newPhotosText(1)).toBe("1 new photo of you since last time");
    expect(newPhotosText(4)).toBe("4 new photos of you since last time");
  });

  it("tells a screen reader about a long check at each quarter", () => {
    const heard = Array.from({ length: 100 }, (_, i) => i + 1).filter((checked) => isQuarter(checked, 100));
    expect(heard).toEqual([25, 50, 75]);
    expect(isQuarter(5, 10)).toBe(false);
  });

  it("looks again when the guest comes back after a minute", () => {
    expect(shouldLookAgain({ now: 60_000, lastLooked: 0 })).toBe(true);
    expect(shouldLookAgain({ now: 59_999, lastLooked: 0 })).toBe(false);
  });
});
