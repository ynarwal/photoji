import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { imageBytes } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ANN = "aaaaaaaa-1111-1111-1111-111111111111";
const DIRECT: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };
const FILES = ["display", "original", "thumb"];

let token = "";
let eventId = 0;

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  token = crypto.randomUUID().replaceAll("-", "");
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', date('now'), ?, ?) RETURNING id").bind(token, Date.now()).first<number>("id");
  eventId = id!;
});
afterEach(() => vi.restoreAllMocks());

async function post(path: string, body: FormData | null = null, withEnv = DIRECT) {
  const ctx = createExecutionContext();
  const init = { method: "POST", headers: { cookie: `guest_name=Ann; ${await signedGuestCookie(token, ANN)}` }, body };
  const response = await worker.fetch(new Request(`https://example.com/e/${token}${path}`, init), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function sendPhoto(): Promise<string> {
  const form = new FormData();
  for (const [name, value] of Object.entries({ type: "image/png", original_bytes: "4", thumb_bytes: "1", display_bytes: "2" })) form.append(name, value);
  const started = await post("/photos/direct", form);
  expect(started.status).toBe(201);
  const { id } = (await started.json()) as { id: string };
  for (const file of FILES) await env.PHOTOS.put(`events/${eventId}/${id}/${file}`, imageBytes(file === "original" ? "image/png" : "image/jpeg", new TextEncoder().encode(file)));
  return id;
}

const count = (table: string) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE event_id = ?`).bind(eventId).first<number>("n");
const storedFiles = async () => (await env.PHOTOS.list({ prefix: `events/${eventId}/` })).objects.map(({ key }) => key.split("/").pop()).sort();

// The database, losing every write run on its own whose SQL starts with `sql`.
function losing(sql: string): Env {
  const db = new Proxy(env.DB, {
    get(target, property) {
      const value = Reflect.get(target, property);
      if (property !== "prepare") return typeof value === "function" ? value.bind(target) : value;
      return (text: string) => target.prepare(text.trimStart().startsWith(sql) ? "SELECT * FROM gone" : text);
    },
  });
  return { ...DIRECT, DB: db };
}

// The database, losing the first write whose SQL has `sql` in it.
function failingOnce(sql: string): Env {
  let hasFailed = false;
  let isNext = false;
  const db = new Proxy(env.DB, {
    get(target, property) {
      if (property === "prepare") {
        return (text: string) => {
          if (text.includes(sql)) isNext = true;
          return target.prepare(text);
        };
      }
      if (property === "batch") {
        return (statements: D1PreparedStatement[]) => {
          if (hasFailed || !isNext) return target.batch(statements);
          hasFailed = true;
          return Promise.reject(new Error("Network connection lost."));
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { ...DIRECT, DB: db };
}

describe("finishing a photo sent straight to storage", () => {
  it("keeps its files and can be tried again when the photo can't be recorded", async () => {
    const id = await sendPhoto();
    const failing = failingOnce("INSERT OR IGNORE INTO photos ");
    expect((await post(`/photos/direct/${id}`, null, failing)).status).toBe(500);
    expect(await storedFiles()).toEqual(FILES);
    expect(await count("pending_uploads")).toBe(1);
    expect(await count("photos")).toBe(0);

    expect((await post(`/photos/direct/${id}`, null, failing)).status).toBe(201);
    expect(await storedFiles()).toEqual(FILES);
    expect(await count("photos")).toBe(1);
  });

  it("still keeps the photo when its guest can't be counted", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await sendPhoto();
    expect((await post(`/photos/direct/${id}`, null, losing("INSERT OR IGNORE INTO event_guests"))).status).toBe(201);
    expect(await count("photos")).toBe(1);
    expect(await count("event_guests")).toBe(0);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("guest not counted: "));
  });

  it("still keeps the photo when the email about running out of room can't be claimed", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await env.DB.prepare("UPDATE events SET plan = 'free' WHERE id = ?").bind(eventId).run();
    await env.DB.prepare(
      `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 159)
        INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT lower(hex(randomblob(16))), ?, 'Zoe', 'image/jpeg', 1 FROM seq`,
    ).bind(eventId).run();
    const id = await sendPhoto();
    expect((await post(`/photos/direct/${id}`, null, losing("UPDATE events SET photo_limit_emailed_plan"))).status).toBe(201);
    expect(await count("photos")).toBe(160);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("limit email failed: "));
  });
});
