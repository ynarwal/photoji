import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { imageBytes, imageOfSize } from "./fake-images";
import { recordPendingUpload, type NewPhoto } from "../src/features/photo-files/queries";
import worker from "../src/index";
import { addEvent, addPhotos, ORIGIN, photosOf, post, quiet, signIn } from "./stripe-events";

const DAY_MS = 86_400_000;
const DIRECT: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const dayFromNow = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);

beforeEach(() => {
  quiet();
});
afterEach(() => vi.restoreAllMocks());

type Early = { id: number; token: string; cookie: string };

async function eventWithTen(plan = "paid"): Promise<Early> {
  const email = `mid_${crypto.randomUUID()}@example.com`;
  const cookie = `${await signIn(email)}; guest_name=Maya`;
  const { id, token } = await addEvent(email, { plan, just_me: 1, event_date: dayFromNow(0) });
  await addPhotos(id, 10);
  return { id, token, cookie };
}

const saveDate = async ({ id, cookie }: Early, date: string) => expect((await post(`/host/events/${id}/details`, cookie, { name: "Gala", date })).status).toBe(303);
const pendingOf = (id: number) => env.DB.prepare("SELECT COUNT(*) AS n FROM pending_uploads WHERE event_id = ?").bind(id).first<number>("n");
const filesOf = async (id: number) => (await env.PHOTOS.list({ prefix: `events/${id}/` })).objects.length;

function photoForm(): FormData {
  const form = new FormData();
  form.append("original", new File([imageOfSize("image/jpeg", 300)], "a.jpg", { type: "image/jpeg" }));
  form.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return form;
}

function directForm(): FormData {
  const form = new FormData();
  const fields = { type: "image/png", original_bytes: "4", thumb_bytes: "1", display_bytes: "2", album: "", width: "40", height: "30" };
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
}

async function sendSlowly(event: Early, path: string, form: FormData, halfway: () => Promise<void>): Promise<Response> {
  const encoded = new Response(form);
  const bytes = new Uint8Array(await encoded.clone().arrayBuffer());
  const half = Math.floor(bytes.length / 2);
  let parts = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      parts++;
      if (parts === 1) return controller.enqueue(bytes.slice(0, half));
      await halfway();
      controller.enqueue(bytes.slice(half));
      controller.close();
    },
  }, { highWaterMark: 0 });
  const headers = { cookie: event.cookie, "content-type": encoded.headers.get("content-type")! };
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}/e/${event.token}${path}`, { method: "POST", headers, body }), DIRECT, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const DOORS = [
  { door: "through the server", path: "/photos", form: photoForm },
  { door: "straight to storage", path: "/photos/direct", form: directForm },
];

it.each(DOORS)("a photo sent slowly $door doesn't start an event whose date moved away while it was on its way", async ({ path, form }) => {
  const event = await eventWithTen();
  const response = await sendSlowly(event, path, form(), () => saveDate(event, dayFromNow(600)));
  expect(response.status).toBe(403);
  expect([await photosOf(event.id), await pendingOf(event.id), await filesOf(event.id)]).toEqual([10, 0, 0]);
});

it.each(DOORS)("a photo sent slowly $door goes in when only the name is saved meanwhile", async ({ path, form }) => {
  const event = await eventWithTen();
  const response = await sendSlowly(event, path, form(), () => saveDate(event, dayFromNow(0)));
  expect(response.status).toBe(201);
  expect(((await photosOf(event.id)) ?? 0) + ((await pendingOf(event.id)) ?? 0)).toBe(11);
});

it("a photo that finishes on its way to storage after the date moved isn't recorded either", async () => {
  const event = await eventWithTen();
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO pending_uploads (id, event_id, guest_id, content_type, created_at) VALUES (?, ?, 'g', 'image/png', ?)").bind(id, event.id, Date.now() - 61 * 60_000).run();
  for (const kind of ["original", "thumb", "display"]) await env.PHOTOS.put(`events/${event.id}/${id}/${kind}`, imageBytes("image/png", [1]));
  const room = { limit: 5_000, since: Date.now() - 60 * 60_000, eventDate: dayFromNow(0), studioId: null, countsBytes: false };
  await saveDate(event, dayFromNow(600));
  const photo: NewPhoto = { id, eventId: event.id, guestName: "Maya", guestId: "g", originalName: null, contentType: "image/png", originalBytes: 1, copyBytes: 2, albumId: null, pending: false, flag: Promise.resolve(null), contentHash: null, width: null, height: null, takenAt: null };
  await expect(recordPendingUpload(env, photo, room)).rejects.toThrow("or to a new event date");
  expect([await photosOf(event.id), await filesOf(event.id)]).toEqual([10, 0]);
});
