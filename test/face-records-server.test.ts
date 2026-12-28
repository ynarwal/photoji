import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { LinkKey } from "../src/client/_link-key";
import { openRecord, parseEventFaces, sealRecord, type EventFaces } from "../src/features/faces/client/_face-records";
import { deleteEvent } from "../src/features/expiry/queries";
import { toHex } from "../src/core/event";

const ORIGIN = "https://example.com";
const HOST = "sealed@example.com";
const TOKEN = "5".repeat(32);
const OTHER_TOKEN = "6".repeat(32);
const photoId = (n: number) => `55555555-0000-0000-0000-${String(n).padStart(12, "0")}`;
const RECORD = btoa("x".repeat(542));

let id = 0;
let otherId = 0;
let cookie = "";
let keyId = "";

const key = LinkKey.create();

async function makeEvent(token: string, host = HOST): Promise<number> {
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, faces_enabled) VALUES (?, 'Sealed', '2026-06-01', ?, ?, 1) RETURNING id")
    .bind(host, token, Date.now())
    .first<{ id: number }>();
  return row!.id;
}

async function addPhoto(eventId: number, n: number, createdAt = 1000 + n): Promise<string> {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?)").bind(photoId(n), eventId, createdAt).run();
  return photoId(n);
}

async function signIn(email: string, session: string): Promise<string> {
  const hash = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session))));
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, email, Date.now() + 3600_000).run();
  return `session=${session}`;
}

const send = (path: string, body: unknown, as = cookie) =>
  exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", headers: { cookie: as, "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body), redirect: "manual" });
const get = (path: string, headers: Record<string, string> = {}) => exports.default.fetch(`${ORIGIN}${path}`, { headers, redirect: "manual" });

const claim = (body: unknown, event = id) => send(`/host/events/${event}/face-key`, body);
const save = (records: unknown, using = keyId, event = id) => send(`/host/events/${event}/face-records`, { keyId: using, records });
const waiting = async (event = id) => ((await (await get(`/host/events/${event}/face-records`, { cookie })).json()) as { photos: string[] }).photos;
const stored = async () => (await env.DB.prepare("SELECT photo_id, event_id, record FROM face_records ORDER BY photo_id").all<{ photo_id: string; event_id: number; record: string }>()).results;

async function list(token = TOKEN, after = ""): Promise<EventFaces> {
  const response = await get(`/e/${token}/face-records${after && `?after=${after}`}`);
  expect(response.status).toBe(200);
  return parseEventFaces(await response.json())!;
}

beforeEach(async () => {
  await env.DB.batch(["face_records", "photos", "sessions", "events"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
  id = await makeEvent(TOKEN);
  otherId = await makeEvent(OTHER_TOKEN, "someone@example.com");
  cookie = await signIn(HOST, "sealed-session");
  keyId = await key.id();
});

describe("the event's key id", () => {
  it("belongs to the first browser that claims it, however often it asks", async () => {
    const first = await claim({ keyId });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ keyId });
    const second = await LinkKey.create().id();
    expect(await (await claim({ keyId: second })).json()).toEqual({ keyId });
    expect(await (await claim({ keyId })).json()).toEqual({ keyId });
  });

  it.each([{}, { keyId: 5 }, { keyId: "" }, { keyId: "A".repeat(32) }, { keyId: "a".repeat(33) }, "not json"])("refuses %j", async (body) => {
    expect((await claim(body)).status).toBe(400);
    expect(await env.DB.prepare("SELECT face_key_id FROM events WHERE id = ?").bind(id).first()).toEqual({ face_key_id: null });
  });

  it("is refused where face search is off, and for another host's event", async () => {
    await env.DB.prepare("UPDATE events SET faces_enabled = 0 WHERE id = ?").bind(id).run();
    expect((await claim({ keyId })).status).toBe(404);
    expect((await claim({ keyId }, otherId)).status).toBe(404);
    const keys = await env.DB.prepare("SELECT face_key_id FROM events").all();
    expect(keys.results).toEqual([{ face_key_id: null }, { face_key_id: null }]);
  });
});

describe("saving records", () => {
  beforeEach(async () => {
    await claim({ keyId });
    for (const n of [1, 2, 3]) await addPhoto(id, n);
    await addPhoto(otherId, 9);
  });

  it("fills in the photos that have none, oldest first", async () => {
    expect(await waiting()).toEqual([photoId(1), photoId(2), photoId(3)]);
    expect((await save([{ photoId: photoId(2), record: RECORD }])).status).toBe(204);
    expect(await waiting()).toEqual([photoId(1), photoId(3)]);
    expect(await stored()).toEqual([{ photo_id: photoId(2), event_id: id, record: RECORD }]);
  });

  it("leaves out videos, which have no faces to find", async () => {
    await env.DB.prepare("UPDATE photos SET duration_ms = 5000 WHERE id = ?").bind(photoId(1)).run();
    expect(await waiting()).toEqual([photoId(2), photoId(3)]);
  });

  it("keeps the first record a photo gets", async () => {
    await save([{ photoId: photoId(1), record: RECORD }]);
    expect((await save([{ photoId: photoId(1), record: btoa("another") }])).status).toBe(204);
    expect((await stored()).map(({ record }) => record)).toEqual([RECORD]);
  });

  it("never touches another event's photo, or one that is gone", async () => {
    expect((await save([{ photoId: photoId(9), record: RECORD }, { photoId: photoId(77), record: RECORD }, { photoId: photoId(1), record: RECORD }])).status).toBe(204);
    expect((await stored()).map(({ photo_id }) => photo_id)).toEqual([photoId(1)]);
    expect((await save([{ photoId: photoId(9), record: RECORD }], keyId, otherId)).status).toBe(404);
  });

  it("refuses records made with a key the event doesn't have, or with face search off", async () => {
    expect((await save([{ photoId: photoId(1), record: RECORD }], await LinkKey.create().id())).status).toBe(409);
    await env.DB.prepare("UPDATE events SET faces_enabled = 0 WHERE id = ?").bind(id).run();
    expect((await save([{ photoId: photoId(1), record: RECORD }])).status).toBe(409);
    expect((await get(`/host/events/${id}/face-records`, { cookie })).status).toBe(404);
    expect(await stored()).toEqual([]);
  });

  it.each([
    ["nothing", []],
    ["no list", null],
    ["more than 25 at once", Array.from({ length: 26 }, (_, n) => ({ photoId: photoId(n), record: RECORD }))],
    ["a photo id that isn't one", [{ photoId: "1", record: RECORD }]],
    ["no record", [{ photoId: photoId(1) }]],
    ["something other than base64", [{ photoId: photoId(1), record: "<script>" }]],
    ["an empty record", [{ photoId: photoId(1), record: "" }]],
    ["a record bigger than the biggest crowd", [{ photoId: photoId(1), record: "A".repeat(21_892) }]],
    ["one bad entry among good ones", [{ photoId: photoId(1), record: RECORD }, 5]],
  ])("refuses %s, saving none of it", async (_, records) => {
    expect((await save(records)).status).toBe(400);
    expect(await stored()).toEqual([]);
  });

  it("takes the record of the biggest crowd, 25 at once", async () => {
    const crowd = Array.from({ length: 128 }, (_, i) => Float32Array.from({ length: 128 }, (__, j) => Math.sin(i * 7 + j)));
    const biggest = await sealRecord(await key.cipher(), id, photoId(1), crowd);
    const records = Array.from({ length: 25 }, (_, n) => ({ photoId: photoId(n + 1), record: biggest }));
    expect((await save(records)).status).toBe(204);
    expect(await stored()).toHaveLength(3);
  });

  it("is only for the event's host", async () => {
    const guest = `guest_name=Ann; guest_id_${TOKEN}=a1a1a1a1-0000-0000-0000-000000000001`;
    const other = await signIn("other@example.com", "other-session");
    for (const as of [guest, other]) {
      expect([302, 404]).toContain((await send(`/host/events/${id}/face-key`, { keyId }, as)).status);
      expect([302, 404]).toContain((await send(`/host/events/${id}/face-records`, { keyId, records: [{ photoId: photoId(1), record: RECORD }] }, as)).status);
      expect([302, 404]).toContain((await get(`/host/events/${id}/face-records`, { cookie: as })).status);
    }
    expect(await stored()).toEqual([]);
  });
});

describe("a guest's list", () => {
  beforeEach(async () => {
    await claim({ keyId });
  });

  it("has every photo they may see and no video, newest first, with null where there is no record", async () => {
    for (const n of [1, 2, 3]) await addPhoto(id, n);
    await addPhoto(otherId, 9);
    await addPhoto(id, 4);
    await env.DB.prepare("UPDATE photos SET duration_ms = 5000 WHERE id = ?").bind(photoId(4)).run();
    await save([{ photoId: photoId(2), record: RECORD }]);
    expect(await list()).toEqual({ photos: [{ id: photoId(3), record: null }, { id: photoId(2), record: RECORD }, { id: photoId(1), record: null }], next: null });
    expect((await list(OTHER_TOKEN)).photos.map((photo) => photo.id)).toEqual([photoId(9)]);
  });

  it("fails out loud when a stored record isn't text, and never sends it", async () => {
    await addPhoto(id, 1);
    await env.DB.prepare("INSERT INTO face_records (photo_id, event_id, record) VALUES (?, ?, x'00')").bind(photoId(1), id).run();
    expect((await get(`/e/${TOKEN}/face-records`)).status).toBe(500);
  });

  it("comes in the same order as the grid when photos share a time", async () => {
    for (const n of [4, 2, 3]) await addPhoto(id, n, 5000);
    const grid = await (await get(`/e/${TOKEN}?fragment=1`)).text();
    const shown = [...grid.matchAll(/class="open"[^>]*data-id="([^"]+)"|data-id="([^"]+)"[^>]*class="open"/g)].map((match) => match[1] ?? match[2]);
    expect((await list()).photos.map((photo) => photo.id)).toEqual(shown);
    expect(shown).toHaveLength(3);
  });

  it("takes three requests for 2,500 photos, and misses none", async () => {
    await env.DB.prepare(
      "INSERT INTO photos (id, event_id, guest_name, content_type, created_at) WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 2499) SELECT printf('55555555-0000-0000-0000-%012d', i), ?, 'Ann', 'image/jpeg', 1000 + i / 7 FROM n",
    )
      .bind(id)
      .run();
    const ids: string[] = [];
    let requests = 0;
    for (let after: string | null = ""; after !== null; requests++) {
      const page: EventFaces = await list(TOKEN, after);
      ids.push(...page.photos.map((photo) => photo.id));
      after = page.next;
    }
    expect(requests).toBe(3);
    expect(ids).toHaveLength(2500);
    expect(new Set(ids).size).toBe(2500);
    expect(ids[0]).toBe(photoId(2499));
    expect(ids.at(-1)).toBe(photoId(0));
  });

  it("is kept by the phone alone, and sent again only when it changed", async () => {
    await addPhoto(id, 1);
    const first = await get(`/e/${TOKEN}/face-records`);
    expect(first.headers.get("cache-control")).toBe("private, no-cache");
    expect(first.headers.get("vary")).toBe("cookie");
    const etag = first.headers.get("etag")!;
    const again = await get(`/e/${TOKEN}/face-records`, { "if-none-match": etag });
    expect(again.status).toBe(304);
    expect(again.headers.get("etag")).toBe(etag);
    expect(await again.text()).toBe("");
    expect((await get(`/e/${TOKEN}/face-records`, { "if-none-match": `"other", W/${etag}` })).status).toBe(304);
    await save([{ photoId: photoId(1), record: RECORD }]);
    expect((await get(`/e/${TOKEN}/face-records`, { "if-none-match": etag })).status).toBe(200);
  });

  it("starts from the newest photo when asked for a page that isn't one", async () => {
    await addPhoto(id, 1);
    for (const after of ["x", "1-", "-1", "1-1-1", "1e9-1"]) expect((await list(TOKEN, after)).photos).toHaveLength(1);
    expect((await list(TOKEN, "1000-1")).photos).toHaveLength(0);
  });

  it("is not found while face search is off", async () => {
    await env.DB.prepare("UPDATE events SET faces_enabled = 0 WHERE id = ?").bind(id).run();
    expect((await get(`/e/${TOKEN}/face-records`)).status).toBe(404);
  });
});

describe("records go when what they are about goes", () => {
  beforeEach(async () => {
    await claim({ keyId });
    for (const n of [1, 2]) await addPhoto(id, n);
    await save([1, 2].map((n) => ({ photoId: photoId(n), record: RECORD })));
    expect(await stored()).toHaveLength(2);
  });

  it("with the photo", async () => {
    const response = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos/${photoId(1)}/delete`, { method: "POST", headers: { cookie }, redirect: "manual" });
    expect(response.status).toBeLessThan(400);
    expect((await stored()).map(({ photo_id }) => photo_id)).toEqual([photoId(2)]);
  });

  it("with the event", async () => {
    await deleteEvent(env, id);
    expect(await stored()).toEqual([]);
  });

  it("when the host turns face search off, for that event only, and the key still fits when it is on again", async () => {
    await env.DB.prepare("INSERT INTO face_records (photo_id, event_id, record) VALUES (?, ?, ?)").bind(await addPhoto(otherId, 9), otherId, RECORD).run();
    const setFaces = (body: string) => exports.default.fetch(`${ORIGIN}/host/events/${id}/faces`, { method: "POST", headers: { cookie, "content-type": "application/x-www-form-urlencoded" }, body, redirect: "manual" });
    await setFaces("faces=1");
    expect(await stored()).toHaveLength(3);
    await setFaces("");
    expect((await stored()).map(({ photo_id }) => photo_id)).toEqual([photoId(9)]);
    await setFaces("faces=1");
    expect(await (await claim({ keyId: await LinkKey.create().id() })).json()).toEqual({ keyId });
    expect(await waiting()).toHaveLength(2);
  });
});

it("a whole visit leaves nothing in the database that opens the faces", async () => {
  await claim({ keyId });
  await addPhoto(id, 1);
  const face = Float32Array.from({ length: 128 }, (_, i) => (i === 0 ? 1 : 0));
  await save([{ photoId: photoId(1), record: await sealRecord(await key.cipher(), id, photoId(1), [face]) }]);

  const [photo] = (await list()).photos;
  expect(await openRecord(await key.cipher(), id, photoId(1), photo!.record!)).toEqual([face]);

  const tables = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{ name: string }>();
  const rows = await Promise.all(tables.results.map(({ name }) => env.DB.prepare(`SELECT * FROM "${name}"`).all()));
  const everything = JSON.stringify(rows.map(({ results }) => results));
  expect(everything).toContain(keyId);
  expect(everything).not.toContain(key.toStore());
  expect(everything).not.toContain(key.toStore().replaceAll("-", "+").replaceAll("_", "/"));
  expect((await env.PHOTOS.list()).objects).toEqual([]);
});
