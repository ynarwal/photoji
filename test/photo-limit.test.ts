import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/index";
import { plans } from "../src/features/plans";
import { signedGuestCookie } from "./guest-cookie";
import { imageBytes, imageOfSize } from "./fake-images";

const ORIGIN = "https://example.com";
const HOST_EMAIL = "photo-limit@example.com";
const GUEST_ID = "11111111-1111-1111-1111-111111111111";
const DIRECT_ENV: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const FREE_FULL = "This event is full. The host can make room for more photos.";
const HOST_FREE_FULL = "This event is full. A free event has room for 200 photos. Upgrade it for room for 5,000, or delete photos you don’t need.";
const HOST_PAID_FULL = "This event is full. A paid event has room for 5,000 photos. To add more, delete photos you don’t need.";

let token = "";
let eventId = 0;
let size = 10;
let sent: ReturnType<typeof vi.spyOn<typeof globalThis, "fetch">>;

beforeEach(() => {
  sent = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));
});
afterEach(() => vi.restoreAllMocks());

async function addEvent(plan: string, photos: number) {
  token = crypto.randomUUID().replaceAll("-", "");
  zoeIdCookie = await signedGuestCookie(token, GUEST_ID);
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, plan) VALUES (?, 'Party', '2026-06-01', ?, ?, ?) RETURNING id")
    .bind(HOST_EMAIL, token, Date.now(), plan)
    .first<{ id: number }>();
  eventId = row!.id;
  await addPhotos(photos);
}

async function addPhotos(photos: number) {
  await env.DB.prepare(
    `WITH RECURSIVE seq(n) AS (SELECT 1 WHERE ?1 > 0 UNION ALL SELECT n + 1 FROM seq WHERE n < ?1)
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT lower(hex(randomblob(16))), ?2, 'Zoe', 'image/jpeg', 1 FROM seq`,
  ).bind(photos, eventId).run();
}

async function send(path: string, body: FormData | null, cookie: string, workerEnv: Env = env) {
  const ctx = createExecutionContext();
  const response = await app.fetch(new Request(`${ORIGIN}/e/${token}${path}`, { method: "POST", body, headers: { cookie } }), workerEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

let zoeIdCookie = "";
const guestCookie = () => `guest_name=Zoe; ${zoeIdCookie}`;

function upload(bytes = imageOfSize("image/jpeg", ++size), cookie = guestCookie()) {
  const body = new FormData();
  body.append("original", new File([bytes], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return send("/photos", body, cookie);
}

function startDirect() {
  const body = new FormData();
  for (const [name, value] of Object.entries({ type: "image/png", original_bytes: "4", thumb_bytes: "1", display_bytes: "2" })) body.append(name, value);
  return send("/photos/direct", body, guestCookie(), DIRECT_ENV);
}

async function hostCookie() {
  const session = crypto.randomUUID();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session));
  const tokenHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(tokenHash, HOST_EMAIL, Date.now() + 3600_000).run();
  return `${guestCookie()}; session=${session}`;
}

const setPlan = (plan: string) => env.DB.prepare("UPDATE events SET plan = ? WHERE id = ?").bind(plan, eventId).run();
const countRows = (table: string) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE event_id = ?`).bind(eventId).first<number>("n");
const roomEmails = () =>
  sent.mock.calls
    .map((call): { subject: string; text: string } => JSON.parse(String((call[1] as RequestInit).body)))
    .filter((mail) => mail.subject === "Running out of room for photos: Party");

const room = async (cookie = guestCookie()) => (await exports.default.fetch(`${ORIGIN}/e/${token}/photos/room`, { headers: { cookie } })).json();
const statusesOf = async (uploads: Promise<Response>[]) => (await Promise.all(uploads)).map(({ status }) => status).sort();
const times = <T>(count: number, make: () => T) => Array.from({ length: count }, make);

async function sendFiles(id: string) {
  for (const [kind, type] of [["original", "image/png"], ["thumb", "image/jpeg"], ["display", "image/jpeg"]] as const) await env.PHOTOS.put(`events/${eventId}/${id}/${kind}`, imageBytes(type, [++size]));
}

const finishDirect = (id: string) => send(`/photos/direct/${id}`, null, guestCookie(), DIRECT_ENV);

describe("how many photos an event can hold", () => {
  it.each([
    ["free", 200, HOST_FREE_FULL],
    ["paid", 5_000, HOST_PAID_FULL],
    ["guests_25", 5_000, HOST_PAID_FULL],
    ["guests_500", 5_000, HOST_PAID_FULL],
  ])("takes the last photo that fits on %s and turns the next one away", async (plan, limit, words) => {
    await addEvent(plan, limit - 1);
    const host = await hostCookie();
    expect(await room(host)).toMatchObject({ left: 1 });
    expect((await upload()).status).toBe(201);
    expect(await countRows("photos")).toBe(limit);
    expect(await room(host)).toMatchObject({ left: 0 });
    const refused = await upload();
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe(FREE_FULL);
    const refusedHost = await upload(undefined, host);
    expect(refusedHost.status).toBe(403);
    expect(await refusedHost.text()).toBe(words);
    expect((await startDirect()).status).toBe(403);
    expect(await countRows("photos")).toBe(limit);
  });

  it("holds to the limit when photos arrive together", async () => {
    await addEvent("free", 195);
    expect(await statusesOf(times(12, () => upload()))).toEqual([...times(5, () => 201), ...times(7, () => 403)]);
    expect(await countRows("photos")).toBe(200);
  });

  it("holds to the limit when photos go straight to storage together", async () => {
    await addEvent("paid", 4_997);
    const started = await Promise.all(times(8, startDirect));
    const taken = started.filter(({ status }) => status === 201);
    expect(taken).toHaveLength(3);
    expect(started.filter(({ status }) => status === 403)).toHaveLength(5);
    expect(await room()).toMatchObject({ left: 0 });
    expect((await upload()).status).toBe(403);
    const ids = await Promise.all(taken.map(async (response) => ((await response.json()) as { id: string }).id));
    for (const id of ids) await sendFiles(id);
    expect(await statusesOf(ids.map(finishDirect))).toEqual([201, 201, 201]);
    expect(await countRows("photos")).toBe(5_000);
  });

  it("holds to the limit when both kinds of upload arrive together", async () => {
    await addEvent("free", 196);
    const statuses = await statusesOf([...times(5, () => upload()), ...times(5, startDirect)]);
    expect(statuses.filter((status) => status === 201)).toHaveLength(4);
    expect(((await countRows("photos")) ?? 0) + ((await countRows("pending_uploads")) ?? 0)).toBe(200);
  });

  it("never fills an event made before pricing", async () => {
    await addEvent("before_pricing", 5_000);
    expect(await room()).toEqual({ left: null, upgrade: null });
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(0);
  });

  it("doesn't count a guest it turned away", async () => {
    await addEvent("free", 200);
    expect((await upload()).status).toBe(403);
    expect(await countRows("event_guests")).toBe(0);
  });

  it("still takes a photo the event already has", async () => {
    await addEvent("free", 199);
    const bytes = imageBytes("image/jpeg", [9, 9, 9]);
    expect((await upload(bytes)).status).toBe(201);
    expect((await upload(bytes)).status).toBe(201);
    expect(await countRows("photos")).toBe(200);
  });

  it("carries on with the photo it refused once the host upgrades", async () => {
    await addEvent("free", 200);
    const bytes = imageBytes("image/jpeg", [7, 7, 7]);
    expect((await upload(bytes)).status).toBe(403);
    expect(await room()).toEqual({ left: 0, upgrade: null });
    expect(await room(await hostCookie())).toEqual({ left: 0, upgrade: { price: "$19", left: 4_800, isMonthly: false } });
    await setPlan("paid");
    expect(await room(await hostCookie())).toEqual({ left: 4_800, upgrade: null });
    expect((await upload(bytes)).status).toBe(201);
    expect(await countRows("photos")).toBe(201);
  });

  it("keeps every photo of an event that went back to free, and takes a new one only once it is under 200", async () => {
    await addEvent("free", 230);
    expect(await room()).toEqual({ left: 0, upgrade: null });
    expect((await upload()).status).toBe(403);
    expect(await countRows("photos")).toBe(230);
    await env.DB.prepare("DELETE FROM photos WHERE id IN (SELECT id FROM photos WHERE event_id = ? LIMIT 31)").bind(eventId).run();
    expect((await upload()).status).toBe(201);
    expect((await upload()).status).toBe(403);
    expect(await countRows("photos")).toBe(200);
  });

  it("counts photos on their way straight to storage, and lets one that started finish", async () => {
    await addEvent("free", 199);
    const started = await startDirect();
    expect(started.status).toBe(201);
    const { id } = (await started.json()) as { id: string };
    expect(await room()).toMatchObject({ left: 0 });
    const refused = await startDirect();
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe(FREE_FULL);
    await sendFiles(id);
    expect((await finishDirect(id)).status).toBe(201);
    expect(await countRows("photos")).toBe(200);
  });

  it("forgets a direct upload that never finished within the hour", async () => {
    await addEvent("free", 199);
    expect((await startDirect()).status).toBe(201);
    await env.DB.prepare("UPDATE pending_uploads SET created_at = ? WHERE event_id = ?").bind(Date.now() - 61 * 60_000, eventId).run();
    expect(await room()).toMatchObject({ left: 1 });
    expect((await upload()).status).toBe(201);
  });

  it("names no limit of the plan before the event starts, when only a few photos fit whatever the plan", async () => {
    await addEvent("free", 0);
    await env.DB.prepare("UPDATE events SET event_date = '2099-06-01', just_me = 0 WHERE id = ?").bind(eventId).run();
    expect(await room(await hostCookie())).toMatchObject({ left: 10, upgrade: null });
  });
});

it("tells the host the event is full only when the last of the room is taken", async () => {
  await addEvent("free", 199);
  const cookie = await hostCookie();
  const hostPage = async () => (await exports.default.fetch(new Request(`https://example.com/host/events/${eventId}`, { headers: { cookie } }))).text();
  expect(await hostPage()).not.toContain('id="photos-full"');
  await addPhotos(1);
  expect(await hostPage()).toContain('id="photos-full"');
});

describe("the email about running out of room", () => {
  it("goes to the host once per plan, at 80% of the limit", async () => {
    await addEvent("free", 158);
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(0);
    expect((await upload()).status).toBe(201);
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(1);
    expect(roomEmails()[0]!.text).toContain('"Party" has reached 160 photos, and a free event has room for 200.');
    expect(roomEmails()[0]!.text).toContain(`/host/events/${eventId}/upgrade`);

    await setPlan("paid");
    await addPhotos(3_900);
    expect((await upload()).status).toBe(201);
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(2);
    expect(roomEmails()[1]!.text).toContain("has reached 4,000 photos, and a paid event has room for 5,000.");
  });

  it("offers no upgrade on a paid event", async () => {
    await addEvent("paid", 4_000);
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(1);
    expect(roomEmails()[0]!.text).toContain("To make room, delete photos you don’t need.");
    expect(roomEmails()[0]!.text).not.toContain("/upgrade");
  });

  it("keeps the photo when the email fails, and tries again with the next one", async () => {
    await addEvent("free", 160);
    vi.spyOn(console, "error").mockImplementation(() => {});
    sent.mockImplementation(async () => new Response("no", { status: 500 }));
    expect((await upload()).status).toBe(201);
    sent.mockClear();
    sent.mockImplementation(async () => new Response("{}"));
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(1);
  });

  async function failFirstSend() {
    await addEvent("free", 170);
    vi.spyOn(console, "error").mockImplementation(() => {});
    sent.mockImplementation(async () => new Response("no", { status: 500 }));
    expect((await upload()).status).toBe(201);
    sent.mockClear();
    sent.mockImplementation(async () => new Response("{}"));
  }

  it("goes from the five-minute job when the first send failed and no more photos arrive, exactly once", async () => {
    await failFirstSend();
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(1);
    expect(roomEmails()[0]!.text).toContain("a free event has room for 200");
    await plans.everyFiveMinutes!(env);
    expect((await upload()).status).toBe(201);
    expect(roomEmails()).toHaveLength(1);
  });

  it("keeps trying from the five-minute job while the send keeps failing", async () => {
    await failFirstSend();
    sent.mockImplementationOnce(async () => new Response("no", { status: 500 }));
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(1);
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(2);
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(2);
  });

  it("isn't sent twice when a photo arrives before the five-minute job", async () => {
    await failFirstSend();
    expect((await upload()).status).toBe(201);
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(1);
  });

  it("isn't sent about the old plan when the event was paid for before the five-minute job", async () => {
    await failFirstSend();
    await setPlan("paid");
    await plans.everyFiveMinutes!(env);
    expect(roomEmails()).toHaveLength(0);
  });
});

describe("face search at the limit", () => {
  const KEY_ID = "a".repeat(32);
  const RECORD = btoa("x".repeat(542));

  async function hostSends(path: string, body: unknown, cookie: string) {
    const request = new Request(`${ORIGIN}/host/events/${eventId}${path}`, { method: "POST", body: JSON.stringify(body), headers: { cookie, "content-type": "application/json" } });
    return app.fetch(request, env, createExecutionContext());
  }
  const waitingForFaces = async (cookie: string) => {
    const response = await app.fetch(new Request(`${ORIGIN}/host/events/${eventId}/face-records`, { headers: { cookie } }), env, createExecutionContext());
    return ((await response.json()) as { photos: string[] }).photos;
  };
  const photosWithFaces = async () => (await env.DB.prepare("SELECT photo_id FROM face_records WHERE event_id = ?").bind(eventId).all()).results.map(({ photo_id }) => photo_id);

  it("stores no face data for a refused photo, and asks for its faces once the event is paid for and it is stored", async () => {
    await addEvent("free", 200);
    await env.DB.prepare("UPDATE events SET faces_enabled = 1 WHERE id = ?").bind(eventId).run();
    const cookie = await hostCookie();
    expect((await hostSends("/face-key", { keyId: KEY_ID }, cookie)).status).toBe(200);
    const before = await waitingForFaces(cookie);
    const photo = imageOfSize("image/jpeg", 4321);

    const refused = await upload(photo, cookie);
    expect(refused.ok).toBe(false);
    expect(await waitingForFaces(cookie)).toEqual(before);
    await hostSends("/face-records", { keyId: KEY_ID, records: [{ photoId: crypto.randomUUID(), record: RECORD }] }, cookie);
    expect(await photosWithFaces()).toEqual([]);

    await setPlan("paid");
    const { id } = (await (await upload(photo, cookie)).json()) as { id: string };
    expect(await waitingForFaces(cookie)).toEqual([...before, id]);
    expect((await hostSends("/face-records", { keyId: KEY_ID, records: [{ photoId: id, record: RECORD }] }, cookie)).status).toBe(204);
    expect(await photosWithFaces()).toEqual([id]);
  });
});
