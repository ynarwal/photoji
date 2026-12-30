import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import { loadFavourites, loadPeople, PEOPLE_LISTED } from "../src/features/favourites/queries";
import app from "../src/index";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const HOST = "favourites@example.com";
const HOUR = 3600_000;

type Event = { id: number; token: string };
type Photo = { name?: string | null; approved?: 0 | 1; duration?: number | null };

const SAM = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER_SAM = "bbbbbbbb-0000-4000-8000-000000000002";
const PRIYA = "cccccccc-0000-4000-8000-000000000003";
const keyOf = (guestId: string) => guestId.slice(0, 13);

beforeAll(async () => {
  for (const [session, email] of [["fav-host", HOST], ["fav-other", "someone@example.com"]] as const) {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(session), email, Date.now() + HOUR).run();
  }
});

async function makeEvent(likesEnabled = 1): Promise<Event> {
  const token = crypto.randomUUID().replaceAll("-", "");
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, likes_enabled) VALUES (?, 'Ana & Theo', '2026-12-29', ?, ?, ?) RETURNING id")
    .bind(HOST, token, Date.now(), likesEnabled)
    .first<number>("id");
  return { id: id!, token };
}

let made = 0;
async function addPhoto(event: Event, { name = null, approved = 1, duration = null }: Photo = {}): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved, original_name, duration_ms) VALUES (?, ?, 'Host', 'image/jpeg', ?, ?, ?, ?)")
    .bind(id, event.id, ++made, approved, name, duration)
    .run();
  return id;
}

const addPhotos = (event: Event, count: number) => Promise.all(Array.from({ length: count }, (_, i) => addPhoto(event, { name: `DSC_${String(i).padStart(4, "0")}.jpg` })));

async function like(photoId: string, guestId: string, name: string, at = 1): Promise<void> {
  await env.DB.prepare("INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) VALUES (?, ?, ?, ?)").bind(photoId, guestId, name, at).run();
}

async function request(path: string, cookie = "session=fav-host", method = "GET"): Promise<{ status: number; text: string }> {
  const ctx = createExecutionContext();
  const response = await app.fetch(new Request(`${ORIGIN}${path}`, { method, headers: { cookie }, redirect: "manual" }), env, ctx);
  const text = await response.text();
  await waitOnExecutionContext(ctx);
  return { status: response.status, text };
}

const cardOf = (text: string): string | null => /<div class="card" id="favourites"[^>]*>[\s\S]*?<\/div>/.exec(text)?.[0] ?? null;
const rowsOf = (text: string) => [...text.matchAll(/<a href="\/host\/events\/\d+\/favourites\/([^"]+)"><strong>([^<]*)<\/strong> <span>([^<]*)<\/span>/g)].map(([, key, name, photos]) => ({ key, name, photos }));
const card = async (event: Event) => cardOf((await request(`/host/events/${event.id}`)).text);
const people = async (event: Event) => (await request(`/host/events/${event.id}/favourites`)).text;
const page = (event: Event, guestId: string, cookie?: string) => request(`/host/events/${event.id}/favourites/${keyOf(guestId)}`, cookie);
const copiedOf = (text: string) => /<textarea id="names"[^>]*>([^<]*)<\/textarea>/.exec(text)?.[1] ?? null;
const thumbsOf = (text: string) => [...text.matchAll(/\/photos\/([0-9a-f-]{36})\/thumb/g)].map(([, id]) => id);

describe("the Favourites card on the event page", () => {
  it("tells the photographer how it works once there is a photo a client can like", async () => {
    const event = await makeEvent();
    expect(await card(event)).toBeNull();
    await addPhoto(event, { approved: 0 });
    expect(await card(event)).toBeNull();
    await addPhoto(event);
    const tip = (await card(event))!;
    expect(tip).toContain("Ask your client to tap the heart on the photos they want. You’ll see their picks here, with file names for Lightroom.");
    expect(tip).not.toMatch(/^<div[^>]* hidden/);
    expect(await people(event)).not.toContain("<li>");
  });

  it("lists each person once, most photos first, and keeps two people called Sam apart", async () => {
    const event = await makeEvent();
    const photos = await addPhotos(event, 3);
    await like(photos[0]!, SAM, "Sam");
    for (const photo of photos) await like(photo, PRIYA, "Priya");
    for (const photo of photos.slice(1)) await like(photo, OTHER_SAM, "Sam");
    expect(rowsOf(await people(event))).toEqual([
      { key: keyOf(PRIYA), name: "Priya", photos: "3 photos" },
      { key: keyOf(OTHER_SAM), name: "Sam", photos: "2 photos" },
      { key: keyOf(SAM), name: "Sam", photos: "1 photo" },
    ]);
  });

  it("shows someone who changed their name once, under the name of their latest like", async () => {
    const event = await makeEvent();
    const [first, second, third] = await addPhotos(event, 3);
    await like(second!, SAM, "Samantha", 30);
    await like(first!, SAM, "Sam", 10);
    await like(third!, SAM, "S", 20);
    expect(rowsOf(await people(event))).toEqual([{ key: keyOf(SAM), name: "Samantha", photos: "3 photos" }]);
    expect((await page(event, SAM)).text).toContain("<h1>Liked by Samantha</h1>");
  });

  it("lists the likes of the host and of a guest that the app itself saved", async () => {
    const event = await makeEvent();
    const [photo] = await addPhotos(event, 1);
    await request(`/e/${event.token}/photos/${photo}/like`, "session=fav-host", "POST");
    await request(`/e/${event.token}/photos/${photo}/like`, `guest_name=Priya; ${await signedGuestCookie(event.token, PRIYA)}`, "POST");
    const rows = rowsOf(await people(event));
    expect(rows.map((row) => row.name).sort()).toEqual(["Host", "Priya"]);
    for (const { key } of rows) expect((await request(`/host/events/${event.id}/favourites/${key}`)).status).toBe(200);
  });

  it("counts only photos that are approved and still there, and only likes that say who gave them", async () => {
    const event = await makeEvent();
    const other = await makeEvent();
    const [kept, deleted] = await addPhotos(event, 2);
    const waiting = await addPhoto(event, { approved: 0 });
    const video = await addPhoto(event, { duration: 5000 });
    for (const photo of [kept!, deleted!, waiting, video, ...(await addPhotos(other, 2))]) await like(photo, SAM, "Sam");
    await like(waiting, PRIYA, "Priya");
    await env.DB.prepare("INSERT INTO likes (photo_id, guest_name, created_at) VALUES (?, 'Old Oli', 1)").bind(kept).run();
    await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(deleted).run();
    expect(rowsOf(await people(event))).toEqual([{ key: keyOf(SAM), name: "Sam", photos: "1 photo" }]);
    expect(thumbsOf((await page(event, SAM)).text)).toEqual([kept]);
    expect((await page(event, PRIYA)).status).toBe(404);
  });

  it("shows five people, and the rest behind Show all", async () => {
    const event = await makeEvent();
    const [photo] = await addPhotos(event, 1);
    for (let i = 0; i < 5; i++) await like(photo!, `${i}0000000-0000-4000-8000-000000000000`, `Guest ${i}`);
    expect(await people(event)).not.toContain("<details>");
    await like(photo!, SAM, "Sam");
    const [first, rest] = (await people(event)).split("<details>");
    expect(rowsOf(first!)).toHaveLength(5);
    expect(rest).toContain("Show all 6");
    expect(rowsOf(rest!)).toEqual([{ key: keyOf(SAM), name: "Sam", photos: "1 photo" }]);
  });

  it("stops at a number of people it can say", async () => {
    const event = await makeEvent();
    const [photo] = await addPhotos(event, 1);
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?2)
        INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) SELECT ?1, printf('%08d-0000-4000-8000-000000000000', i), 'Guest', 1 FROM n`,
    )
      .bind(photo, PEOPLE_LISTED + 10)
      .run();
    const text = await people(event);
    expect(rowsOf(text)).toHaveLength(PEOPLE_LISTED);
    expect(text).toContain(`Show the first ${PEOPLE_LISTED}`);
  });

  it("stays hidden with likes off until its script finds picks, and then says where to switch likes on", async () => {
    const event = await makeEvent(0);
    expect(await card(event)).toBeNull();
    const photo = await addPhoto(event);
    const text = (await card(event))!;
    expect(text).toMatch(/^<div[^>]* hidden>/);
    expect(text).toContain("Likes are off");
    expect(text).toContain(`<a href="/host/events/${event.id}/settings">Switch them on in More options</a>`);
    expect(text).not.toContain("tap the heart");
    await like(photo, SAM, "Sam");
    expect(rowsOf(await people(event))).toHaveLength(1);
  });

  it("is only on the event's first page, and neither it nor the list carries a whole guest id", async () => {
    const event = await makeEvent();
    await like(await addPhoto(event, { name: "DSC_0412.jpg" }), SAM, "<b>Sam</b>");
    const first = (await request(`/host/events/${event.id}`)).text;
    const list = await people(event);
    expect(cardOf(first)).toContain(`data-event-id="${event.id}"`);
    expect(list).toContain("<strong>&#60;b&#62;Sam&#60;/b&#62;</strong>");
    for (const path of ["/guest-page", "/settings", "/stats", "/edit"]) expect((await request(`/host/events/${event.id}${path}`)).text, path).not.toContain('id="favourites"');
    for (const text of [first, list, (await page(event, SAM)).text]) expect(text).not.toContain(SAM);
  });

  it("sends a host who opens the list's own address to the card", async () => {
    const event = await makeEvent();
    const response = await app.fetch(new Request(`${ORIGIN}/host/events/${event.id}/favourites`, { headers: { cookie: "session=fav-host", "sec-fetch-dest": "document" }, redirect: "manual" }), env, createExecutionContext());
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/host/events/${event.id}#favourites`);
  });
});

describe("one person's favourites", () => {
  it("shows as many photos as the card counts, in the order they were added, with their names to copy", async () => {
    const event = await makeEvent();
    const photos = await addPhotos(event, 4);
    for (const photo of [photos[3]!, photos[0]!, photos[2]!]) await like(photo, SAM, "Sam");
    await like(photos[1]!, PRIYA, "Priya");
    const { status, text } = await page(event, SAM);
    expect(status).toBe(200);
    expect(thumbsOf(text)).toEqual([photos[0], photos[2], photos[3]]);
    expect(rowsOf(await people(event))).toContainEqual({ key: keyOf(SAM), name: "Sam", photos: "3 photos" });
    expect(text).toContain('<p class="dateline">3 photos</p>');
    expect(copiedOf(text)).toBe("DSC_0000, DSC_0002, DSC_0003");
    expect(text).toContain('data-copied="Copied 3 file names"');
    expect(text).toContain("open this shoot’s folder");
    expect(text).toContain("Contains (not Contains All)");
    expect(text).not.toContain("no file name to copy");
    expect(text).not.toContain("can’t search for");
  });

  it("says how many photos have no name, and which names Lightroom can't search for", async () => {
    const event = await makeEvent();
    for (const name of ["DSC_0412.jpg", "First dance.jpg", "Smith (1 of 9).jpg", null, null]) await like(await addPhoto(event, { name }), SAM, "Sam");
    const { text } = await page(event, SAM);
    expect(copiedOf(text)).toBe("DSC_0412");
    expect(text).toContain('data-copied="Copied 1 file name"');
    expect(text).toContain("Lightroom can’t search for 2 file names, because of a space or symbol in them, so they aren’t copied: First dance.jpg, Smith (1 of 9).jpg");
    expect(text).toContain("2 photos have no file name to copy. Guests added them, or they were added before we kept file names.");
    expect(thumbsOf(text)).toHaveLength(5);
  });

  it("has no Copy button when there is nothing to copy", async () => {
    const event = await makeEvent();
    await like(await addPhoto(event), SAM, "Sam");
    const { text } = await page(event, SAM);
    expect(text).toContain("1 photo has no file name to copy.");
    expect(text).not.toContain("copy-names");
    expect(copiedOf(text)).toBeNull();
  });

  it("answers only the event's host, and only about people who liked a photo of this event", async () => {
    const event = await makeEvent();
    const other = await makeEvent();
    await like(await addPhoto(event, { name: "DSC_0412.jpg" }), SAM, "Sam");
    await like(await addPhoto(other, { name: "DSC_0999.jpg" }), PRIYA, "Priya");
    expect((await page(event, SAM)).status).toBe(200);
    expect((await page(event, PRIYA)).status).toBe(404);
    for (const cookie of ["session=fav-other", "", `guest_name=Sam; ${await signedGuestCookie(event.token, SAM)}`]) {
      const usual = await request(`/host/events/${event.id}/cards`, cookie);
      expect(usual.status).toBe(404);
      expect(await page(event, SAM, cookie)).toEqual(usual);
      expect(await request(`/host/events/${event.id}/favourites`, cookie)).toEqual(usual);
    }
  });

  it("stops at a like whose name isn't text, rather than showing it", async () => {
    const event = await makeEvent();
    const photo = await addPhoto(event);
    await env.DB.prepare("INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) VALUES (?, ?, X'01', 1)").bind(photo, SAM).run();
    await expect(loadPeople(env, event.id)).rejects.toThrow("A like has a column of the wrong type");
    await expect(loadFavourites(env, event.id, keyOf(SAM))).rejects.toThrow("A like has a column of the wrong type");
  });
});
