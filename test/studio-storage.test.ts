import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { studioBytesSql } from "../src/core/photos";
import worker from "../src/index";
import { imageOfSize } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";
import { addEvent, quiet, signIn } from "./stripe-events";
import { clearStudios, FakeStripe, moveTime, startStudio, visit } from "./studio-stripe";

const GB = 1000 ** 3;
const LIMIT = 200 * GB;
const HOUR = 60 * 60 * 1000;
const DIRECT: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const HOST_FULL = "Your Studio plan’s 200 GB is full. Delete an event or photos you don’t need to make room, or wait for an event to expire.";
const GUEST_FULL = "This event is full. The host can make room for more photos.";
const ANN = "aaaaaaaa-1111-1111-1111-111111111111";
const BOB = "bbbbbbbb-2222-2222-2222-222222222222";

let stripe: FakeStripe;
let size = 100;

beforeEach(async () => {
  await clearStudios();
  stripe = new FakeStripe();
  quiet();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await clearStudios();
});

type Event = { id: number; token: string; email: string };

async function newEvent(email: string): Promise<Event> {
  const form = { name: "Shoot", date: new Date().toISOString().slice(0, 10), mode: "everyone" };
  const made = await visit("/host", email, { method: "POST", form, flag: null });
  const id = Number(/^\/host\/events\/(\d+)/.exec(made.headers.get("location") ?? "")?.[1]);
  const token = await env.DB.prepare("SELECT share_token FROM events WHERE id = ?").bind(id).first<string>("share_token");
  return { id, token: token!, email };
}

async function studioEvent(name: string): Promise<Event> {
  const email = `${name}@example.com`;
  await startStudio(stripe, name.replaceAll("-", ""), email);
  return newEvent(email);
}

const guest = async ({ token }: Event, id = ANN) => `guest_name=Ann; ${await signedGuestCookie(token, id)}`;
const host = async (event: Event) => `${await guest(event)}; ${await signIn(event.email)}`;

async function call(event: Event, method: string, path: string, cookie: string, body: BodyInit | null = null, headers: Record<string, string> = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`https://example.com${path.startsWith("/host") ? path : `/e/${event.token}${path}`}`, { method, headers: { cookie, ...headers }, body, redirect: "manual" }), DIRECT, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const jpeg = (bytes: number) => imageOfSize("image/jpeg", bytes);
const file = (bytes: Uint8Array<ArrayBuffer>) => new File([bytes], "a.jpg", { type: "image/jpeg" });

async function upload(event: Event, cookie: string, original = jpeg(++size), fields: Record<string, string> = {}): Promise<Response> {
  const form = new FormData();
  form.append("original", file(original));
  form.append("thumb", file(jpeg(5)));
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return call(event, "POST", "/photos", cookie, form);
}

const idOf = async (response: Response) => ((await response.json()) as { id: string }).id;

function start(event: Event, cookie: string, bytes: number, fields: Record<string, string> = {}): Promise<Response> {
  const form = new FormData();
  for (const [name, value] of Object.entries({ type: "image/jpeg", original_bytes: String(bytes), thumb_bytes: "5", display_bytes: "6", ...fields })) form.append(name, value);
  return call(event, "POST", "/photos/direct", cookie, form);
}

async function arrive(event: Event, id: string, original: Uint8Array<ArrayBuffer>): Promise<void> {
  const folder = `events/${event.id}/${id}`;
  await Promise.all([env.PHOTOS.put(`${folder}/original`, original), env.PHOTOS.put(`${folder}/thumb`, jpeg(5)), env.PHOTOS.put(`${folder}/display`, jpeg(6))]);
}

const finish = (event: Event, cookie: string, id: string) => call(event, "POST", `/photos/direct/${id}`, cookie);

const totalOf = (id: number) => env.DB.prepare("SELECT photo_bytes FROM events WHERE id = ?").bind(id).first<number | null>("photo_bytes");
const sumOf = (id: number) => env.DB.prepare("SELECT COALESCE(SUM(original_bytes), 0) AS bytes FROM photos WHERE event_id = ?").bind(id).first<number>("bytes");
const copyTotalOf = (id: number) => env.DB.prepare("SELECT copy_bytes FROM events WHERE id = ?").bind(id).first<number | null>("copy_bytes");
const copySumOf = (id: number) => env.DB.prepare("SELECT COALESCE(SUM(copy_bytes), 0) AS bytes FROM photos WHERE event_id = ?").bind(id).first<number>("bytes");
const countOf = (id: number) => env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE event_id = ?").bind(id).first<number>("n");

async function expectExact(event: Event, bytes: number): Promise<void> {
  expect(await sumOf(event.id)).toBe(bytes);
  expect(await totalOf(event.id)).toBe(bytes);
  expect(await copyTotalOf(event.id)).toBe(await copySumOf(event.id));
}

async function fill(event: Event, bytes: number): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, original_bytes) VALUES (?, ?, 'Zoe', 'image/jpeg', 1, ?)").bind(crypto.randomUUID(), event.id, bytes),
    env.DB.prepare("UPDATE events SET photo_bytes = COALESCE(photo_bytes, 0) + ? WHERE id = ?").bind(bytes, event.id),
  ]);
}

describe("an event's total is the sum of its photos", () => {
  it("after a photo sent through the server, and the same photo sent again by anyone", async () => {
    const event = await studioEvent("total-server");
    expect(await totalOf(event.id)).toBe(0);
    const photo = jpeg(300);
    expect((await upload(event, await guest(event), photo)).status).toBe(201);
    await expectExact(event, 300);
    expect((await upload(event, await guest(event), photo)).status).toBe(201);
    expect((await upload(event, await guest(event, BOB), photo)).status).toBe(201);
    await Promise.all([1, 2, 3].map(async () => upload(event, await guest(event), jpeg(301))));
    expect(await countOf(event.id)).toBe(2);
    await expectExact(event, 601);
  });

  it("after a photo sent straight to storage, finished twice at once and again later", async () => {
    const event = await studioEvent("total-direct");
    const cookie = await guest(event);
    const id = await idOf(await start(event, cookie, 400));
    await expectExact(event, 0);
    await arrive(event, id, jpeg(400));
    const both = await Promise.all([finish(event, cookie, id), finish(event, cookie, id)]);
    expect(both.map(({ status }) => status)).toContain(201);
    await expectExact(event, 400);
    await finish(event, cookie, id);
    await expectExact(event, 400);
  });

  it("after a direct upload of a photo the event already has", async () => {
    const event = await studioEvent("total-copy");
    const cookie = await guest(event);
    await upload(event, cookie, jpeg(500));
    const id = await idOf(await start(event, cookie, 500));
    await arrive(event, id, jpeg(500));
    expect(await idOf(await finish(event, cookie, id))).not.toBe(id);
    expect(await countOf(event.id)).toBe(1);
    await expectExact(event, 500);
  });

  it("after an upload that is abandoned, given up on, or turns out not to be a photo", async () => {
    const event = await studioEvent("total-abandoned");
    const cookie = await guest(event);
    const abandoned = await idOf(await start(event, cookie, 600));
    const notPhoto = await idOf(await start(event, cookie, 600));
    await arrive(event, notPhoto, new Uint8Array(600).fill(7));
    expect((await finish(event, cookie, notPhoto)).status).toBe(415);
    await start(event, cookie, 600, { gave_up: abandoned });
    await expectExact(event, 0);
    moveTime(25 * HOUR);
    await worker.scheduled({ cron: "0 3 * * *", scheduledTime: Date.now(), noRetry() {} }, DIRECT);
    await expectExact(event, 0);
  });

  it("after the host or the guest who added it deletes a photo, twice", async () => {
    const event = await studioEvent("total-delete");
    const [ann, owner] = [await guest(event), await host(event)];
    const [byGuest, byHost] = [await idOf(await upload(event, ann, jpeg(700))), await idOf(await upload(event, ann, jpeg(701)))];
    await expectExact(event, 1401);
    for (const [cookie, id] of [[ann, byGuest], [owner, byHost]] as const) {
      for (let tries = 0; tries < 2; tries++) await call(event, "POST", `/photos/${id}/delete`, cookie);
    }
    expect(await countOf(event.id)).toBe(0);
    await expectExact(event, 0);
  });

  it("after a guest deletes a photo another guest added too, which stays", async () => {
    const event = await studioEvent("total-shared");
    const [ann, bob] = [await guest(event), await guest(event, BOB)];
    const id = await idOf(await upload(event, ann, jpeg(800)));
    await upload(event, bob, jpeg(800));
    await call(event, "POST", `/photos/${id}/delete`, ann);
    expect(await countOf(event.id)).toBe(1);
    await expectExact(event, 800);
    await call(event, "POST", `/photos/${id}/delete`, bob);
    expect(await countOf(event.id)).toBe(0);
    await expectExact(event, 0);
  });

  it("after an album is deleted, which keeps its photos", async () => {
    const event = await studioEvent("total-album");
    const album = await env.DB.prepare("INSERT INTO albums (event_id, name, created_at) VALUES (?, 'Dancing', 1) RETURNING id").bind(event.id).first<number>("id");
    await upload(event, await guest(event), jpeg(900), { album: String(album) });
    const deleted = await call(event, "POST", `/albums/${album}/delete`, await host(event));
    expect(deleted.status).toBeLessThan(400);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM albums WHERE event_id = ?").bind(event.id).first("n")).toBe(0);
    await expectExact(event, 900);
  });

  it("while a photo waits for the host, and after it is approved or turned down", async () => {
    const event = await studioEvent("total-review");
    await env.DB.prepare("UPDATE events SET approval_required = 1 WHERE id = ?").bind(event.id).run();
    const [kept, refused] = [await idOf(await upload(event, await guest(event), jpeg(1000))), await idOf(await upload(event, await guest(event), jpeg(1001)))];
    await expectExact(event, 2001);
    const cookie = await host(event);
    expect((await call(event, "POST", `/host/events/${event.id}/review/${kept}/approve`, cookie)).status).toBeLessThan(400);
    await expectExact(event, 2001);
    expect((await call(event, "POST", `/host/events/${event.id}/review/${refused}/delete`, cookie)).status).toBeLessThan(400);
    await expectExact(event, 1000);
    for (const bytes of [1002, 1003]) await upload(event, await guest(event), jpeg(bytes));
    expect((await call(event, "POST", `/host/events/${event.id}/review/all/approve`, cookie)).status).toBeLessThan(400);
    expect(await countOf(event.id)).toBe(3);
    await expectExact(event, 3005);
  });

  it("after the host deletes several photos, or everything one guest added", async () => {
    const event = await studioEvent("total-many");
    const ids = await Promise.all([1300, 1301, 1302].map(async (bytes) => idOf(await upload(event, await guest(event), jpeg(bytes)))));
    await expectExact(event, 3903);
    const cookie = await host(event);
    const json = { "content-type": "application/json" };
    expect((await call(event, "POST", "/photos/delete", cookie, JSON.stringify({ ids: [ids[0], ids[1], ids[0]] }), json)).status).toBeLessThan(400);
    expect(await countOf(event.id)).toBe(1);
    await expectExact(event, 1302);
    expect((await call(event, "POST", "/photos/delete-by", cookie, JSON.stringify({ name: "Ann" }), json)).status).toBeLessThan(400);
    expect(await countOf(event.id)).toBe(0);
    await expectExact(event, 0);
  });

  it("when a free event moves to the plan, though nothing was counted before", async () => {
    const email = "total-moves@example.com";
    const { id, token } = await addEvent(email);
    const event = { id, token, email };
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, original_bytes) VALUES (?, ?, 'Zoe', 'image/jpeg', 1, 1100)").bind(crypto.randomUUID(), id).run();
    expect(await totalOf(id)).toBeNull();
    await upload(event, await guest(event), jpeg(100));
    expect(await totalOf(id)).toBeNull();
    await startStudio(stripe, "totalmoves", email);
    await expectExact(event, 1200);
    await upload(event, await guest(event), jpeg(101));
    await expectExact(event, 1301);
  });

  it("is gone with the event, whether the host deletes it or it expires", async () => {
    const event = await studioEvent("total-gone");
    await upload(event, await guest(event), jpeg(1200));
    await visit(`/host/events/${event.id}/delete`, event.email, { method: "POST", form: { confirm_name: "Shoot" }, flag: null });
    expect(await totalOf(event.id)).toBeNull();
    expect(await countOf(event.id)).toBe(0);
  });
});

describe("200 GB of original photos", () => {
  const refusal = async (response: Response) => [response.status, await response.text()];

  it("is shared by all of a studio's events, and turns the next photo away in words for each reader", async () => {
    const first = await studioEvent("full");
    const second = await newEvent(first.email);
    await fill(first, 150 * GB);
    await fill(second, 50 * GB - 1);
    expect((await upload(second, await guest(second))).status).toBe(201);
    for (const event of [first, second]) {
      expect(await refusal(await upload(event, await guest(event)))).toEqual([403, GUEST_FULL]);
      expect(await refusal(await start(event, await guest(event), 100))).toEqual([403, GUEST_FULL]);
      expect(await refusal(await upload(event, await host(event)))).toEqual([403, HOST_FULL]);
      expect(await refusal(await start(event, await host(event), 100))).toEqual([403, HOST_FULL]);
    }
  });

  it("deletes nothing, and takes photos again as soon as there is room", async () => {
    const event = await studioEvent("room-again");
    const other = await newEvent(event.email);
    await fill(event, 10 * GB);
    await fill(other, 190 * GB);
    expect((await upload(event, await guest(event))).status).toBe(403);
    expect([await countOf(event.id), await countOf(other.id)]).toEqual([1, 1]);
    await visit(`/host/events/${other.id}/delete`, event.email, { method: "POST", form: { confirm_name: "Shoot" }, flag: null });
    expect((await upload(event, await guest(event))).status).toBe(201);
  });

  it("still accepts a photo the event already has, which takes no space", async () => {
    const event = await studioEvent("same-again");
    const photo = jpeg(333);
    await upload(event, await guest(event), photo);
    await fill(event, LIMIT);
    expect((await upload(event, await guest(event, BOB), photo)).status).toBe(201);
    expect((await upload(event, await guest(event, BOB))).status).toBe(403);
  });

  it("leaves out expired events, other studios and an event bought on its own", async () => {
    const event = await studioEvent("not-counted");
    const [expired, bought] = [await newEvent(event.email), await newEvent(event.email)];
    const stranger = await studioEvent("stranger");
    for (const full of [expired, bought, stranger]) await fill(full, LIMIT);
    expect((await upload(event, await guest(event))).status).toBe(403);
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1, expired.id).run();
    await env.DB.prepare("UPDATE events SET plan = 'paid' WHERE id = ?").bind(bought.id).run();
    expect((await upload(event, await guest(event))).status).toBe(201);
    expect((await upload(bought, await guest(bought))).status).toBe(201);
    expect((await upload(stranger, await guest(stranger))).status).toBe(403);
  });

  it("lets one of several photos sent together through the server take the last room", async () => {
    const event = await studioEvent("race-server");
    await fill(event, LIMIT - 1);
    const cookie = await guest(event);
    const answers = await Promise.all(Array.from({ length: 6 }, () => upload(event, cookie)));
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 403, 403, 403, 403, 403]);
    expect(await countOf(event.id)).toBe(2);
    expect(await sumOf(event.id)).toBe(await totalOf(event.id));
  });

  it("lets one of several started together on their way to storage take the last room, in different events too", async () => {
    const event = await studioEvent("race-direct");
    const other = await newEvent(event.email);
    await fill(event, LIMIT - 1);
    const answers = await Promise.all([event, other, event, other].map(async (one) => start(one, await guest(one), 5_000_000)));
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 403, 403, 403]);
  });

  it("counts a photo still on its way, and lets it in though the rest filled up meanwhile", async () => {
    const event = await studioEvent("on-its-way");
    const cookie = await guest(event);
    await fill(event, LIMIT - 1000);
    const id = await idOf(await start(event, cookie, 2000));
    expect((await start(event, cookie, 2000)).status).toBe(403);
    expect((await upload(event, cookie)).status).toBe(403);
    await arrive(event, id, jpeg(2000));
    expect((await finish(event, cookie, id)).status).toBe(201);
    expect(await totalOf(event.id)).toBe(LIMIT + 1000);
    expect((await start(event, cookie, 2000)).status).toBe(403);
  });

  it("gives the room back when an upload is given up on or never finishes", async () => {
    const event = await studioEvent("given-up");
    const cookie = await guest(event);
    await fill(event, LIMIT - 1000);
    const id = await idOf(await start(event, cookie, 2000));
    expect((await start(event, cookie, 2000)).status).toBe(403);
    expect((await start(event, cookie, 2000, { gave_up: id })).status).toBe(201);
    expect((await start(event, cookie, 2000)).status).toBe(403);
    moveTime(HOUR + 1000);
    expect((await start(event, cookie, 2000)).status).toBe(201);
  });

  it("also ends when the smaller copies outweigh 200 GB, which real photos never do", async () => {
    const event = await studioEvent("copies");
    await env.DB.prepare("UPDATE events SET copy_bytes = ? WHERE id = ?").bind(LIMIT, event.id).run();
    expect((await upload(event, await guest(event))).status).toBe(403);
    expect((await start(event, await guest(event), 100)).status).toBe(403);
  });

  it("does not apply to free or paid events", async () => {
    for (const plan of ["free", "paid"]) {
      const email = `storage-${plan}@example.com`;
      const event = { ...(await addEvent(email, { plan })), email };
      await fill(event, LIMIT);
      expect((await upload(event, await guest(event))).status).toBe(201);
    }
  });
});

describe("asking for room", () => {
  const room = async (event: Event, cookie: string) => (await call(event, "GET", "/photos/room", cookie)).json();

  it("says there is none while the storage is full, why only to the host, and how much once there is", async () => {
    const event = await studioEvent("ask-room");
    await fill(event, LIMIT);
    expect(await room(event, await guest(event))).toEqual({ left: 0, upgrade: null });
    expect(await room(event, await host(event))).toEqual({ left: 0, upgrade: null, fullBecause: HOST_FULL });
    await env.DB.prepare("UPDATE events SET photo_bytes = 0 WHERE id = ?").bind(event.id).run();
    expect(await room(event, await guest(event))).toMatchObject({ left: 4_999 });
    expect(await room(event, await host(event))).not.toHaveProperty("fullBecause");
  });
});

describe("the nightly recount", () => {
  const night = () => worker.scheduled({ cron: "0 3 * * *", scheduledTime: Date.now(), noRetry() {} }, DIRECT);

  it("puts a wrong total right, says which event it was, and deletes nothing", async () => {
    const event = await studioEvent("drifted");
    const right = await newEvent(event.email);
    for (const one of [event, right]) await upload(one, await guest(one), jpeg(1500));
    await env.DB.prepare("UPDATE events SET photo_bytes = ?, copy_bytes = 7 WHERE id = ?").bind(LIMIT, event.id).run();
    expect((await upload(event, await guest(event))).status).toBe(403);
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await night();
    await expectExact(event, 1500);
    const said = (one: Event) => warned.mock.calls.map(([line]) => String(line)).filter((line) => line.includes(`storage total of event ${one.id}:`));
    expect(said(right)).toEqual([]);
    const lines = said(event);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain(String(LIMIT));
    expect(await countOf(event.id)).toBe(1);
    expect((await upload(event, await guest(event))).status).toBe(201);
    warned.mockClear();
    await night();
    expect(warned.mock.calls.filter(([line]) => String(line).includes("storage total"))).toEqual([]);
  });

  it("counts an event that was never counted, without calling it wrong", async () => {
    const event = await studioEvent("never-counted");
    await upload(event, await guest(event), jpeg(1600));
    await env.DB.prepare("UPDATE events SET photo_bytes = NULL, copy_bytes = NULL WHERE id = ?").bind(event.id).run();
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await night();
    await expectExact(event, 1600);
    expect(warned.mock.calls.filter(([line]) => String(line).includes("storage total"))).toEqual([]);
  });
});

describe("with 50,600 photos in eleven events", () => {
  it("reads a few rows for each event instead of every photo, on both ways to add one", async () => {
    const first = await studioEvent("fifty-thousand");
    const events = [first];
    while (events.length < 11) events.push(await newEvent(first.email));
    for (const { id } of events) {
      await env.DB.prepare(
        `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 4600)
          INSERT INTO photos (id, event_id, guest_name, content_type, created_at, original_bytes, copy_bytes) SELECT lower(hex(randomblob(16))), ?, 'Zoe', 'image/jpeg', 1, 3900000, 700000 FROM seq`,
      ).bind(id).run();
    }
    await worker.scheduled({ cron: "0 3 * * *", scheduledTime: Date.now(), noRetry() {} }, DIRECT);
    const studioId = await env.DB.prepare("SELECT studio_id FROM events WHERE id = ?").bind(first.id).first<number>("studio_id");
    const { results, meta } = await env.DB.prepare(`SELECT ${studioBytesSql("?1", "?2")} AS bytes`).bind(studioId, Date.now()).run();
    expect(results).toEqual([{ bytes: 50_600 * 3_900_000 }]);
    expect(meta.rows_read).toBeLessThan(100);
    expect((await upload(first, await guest(first))).status).toBe(201);
    expect((await start(first, await guest(first), 5_000_000)).status).toBe(201);
  });
});
