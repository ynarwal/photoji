import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { inspectRoutes } from "hono/dev";
import { beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import worker, { app } from "../src/index";
import { imageBytes } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const SOURCE = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const ORIGIN = "https://example.com";
const HOST_EMAIL = "hidden-names@example.com";
const UPLOADER = "11111111-0000-0000-0000-000000000001";
const OTHER_GUEST = "22222222-0000-0000-0000-000000000002";
const LIKER = UPLOADER;
const HOUR_MS = 3600_000;
const MARK = "Zq7731name";
const HIDDEN = new RegExp(MARK, "i");
const DIRECT: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };

const VISITORS = ["the host", "a guest who added the same photos", "another guest", "a guest without an id", "another host", "someone with only the link"] as const;
const REVEALS = ["now", "never"] as const;
type Visitor = (typeof VISITORS)[number];
type Event = { id: number; token: string; photos: string[] };

const events = new Map<string, Event>();
let photoNumber = 0;

const cookieOf = async (visitor: Visitor, token: string): Promise<string> =>
  ({
    "the host": `session=hidden-host; guest_id_${token}=99999999-0000-0000-0000-000000000009`,
    "a guest who added the same photos": `guest_name=Una; ${await signedGuestCookie(token, UPLOADER)}`,
    "another guest": `guest_name=Oli; ${await signedGuestCookie(token, OTHER_GUEST)}`,
    "a guest without an id": "guest_name=Noa",
    "another host": "session=hidden-other",
    "someone with only the link": "",
  })[visitor];

async function send(method: string, path: string, cookie: string, body: BodyInit | null = null, withEnv: Env = env): Promise<{ status: number; everything: string }> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}${path}`, { method, headers: { cookie }, body, redirect: "manual" }), withEnv, ctx);
  const text = new TextDecoder("latin1").decode(await response.arrayBuffer());
  await waitOnExecutionContext(ctx);
  return { status: response.status, everything: `${JSON.stringify([...response.headers])}\n${text}` };
}

function photoForm(): { form: FormData; bytes: Uint8Array<ArrayBuffer> } {
  const bytes = imageBytes("image/jpeg", [++photoNumber]);
  const form = new FormData();
  const name = `${MARK}_${photoNumber}.jpg`;
  form.append("original_name", name);
  form.append("original", new File([bytes], name, { type: "image/jpeg" }));
  form.append("thumb", new File([imageBytes("image/jpeg", [1])], "thumb.jpg", { type: "image/jpeg" }));
  form.append("display", new File([imageBytes("image/jpeg", [2])], "display.jpg", { type: "image/jpeg" }));
  return { form, bytes };
}

async function addEvent(reveal: string): Promise<Event> {
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, faces_enabled, reveal_mode, download_token) VALUES (?, 'Wedding', '2026-06-01', ?, ?, 'paid', 1, ?, ?) RETURNING id",
  )
    .bind(HOST_EMAIL, token, Date.now(), reveal, crypto.randomUUID().replaceAll("-", ""))
    .first<{ id: number }>();
  const host = await cookieOf("the host", token);
  for (let i = 0; i < 3; i++) expect((await send("POST", `/e/${token}/photos`, host, photoForm().form)).status).toBe(201);
  const rows = await env.DB.prepare("SELECT id, original_name FROM photos WHERE event_id = ? ORDER BY rowid").bind(row!.id).all<{ id: string; original_name: string }>();
  expect(rows.results.map((photo) => photo.original_name)).toEqual([expect.stringMatching(HIDDEN), expect.stringMatching(HIDDEN), expect.stringMatching(HIDDEN)]);
  const photos = rows.results.map((photo) => photo.id);
  for (const id of photos) await env.DB.prepare("INSERT INTO photo_uploaders (photo_id, guest_id) VALUES (?, ?)").bind(id, UPLOADER).run();
  await env.DB.prepare("UPDATE photos SET approved = 0 WHERE id = ?").bind(photos[2]).run();
  for (const id of photos) await env.DB.prepare("INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) VALUES (?, ?, 'Una', 1)").bind(id, LIKER).run();
  return { id: row!.id, token, photos };
}

beforeAll(async () => {
  for (const [session, email] of [["hidden-host", HOST_EMAIL], ["hidden-other", "someone-else@example.com"]] as const) {
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(session), email, Date.now() + HOUR_MS).run();
  }
  for (const reveal of REVEALS) events.set(reveal, await addEvent(reveal));
});

// Every GET route the app has, filled in with this event, so a route added later is asked too.
function pathsOf({ id, token, photos }: Event): string[] {
  const fill = (path: string, photo: string) =>
    path
      .replace(/:token(\{(?:[^{}]|\{[^}]*\})*\})?/, token)
      .replace(/^(\/(?:host\/events|admin\/sites))\/:id\{[^}]*\}/, `$1/${id}`)
      .replace(/:person\{(?:[^{}]|\{[^}]*\})*\}/, LIKER.slice(0, 13))
      .replace(/:id\{(?:[^{}]|\{[^}]*\})*\}/, photo);
  const eachChoice = (path: string): string[] => {
    const choices = /:\w+\{([\w-]+(?:\|[\w-]+)+)\}/.exec(path);
    return choices ? choices[1]!.split("|").flatMap((choice) => eachChoice(path.replace(choices[0], choice))) : [path];
  };
  const isPage = (path: string) => !path.includes("*") && !path.startsWith("/assets/") && !path.startsWith("/fonts/");
  const registered = inspectRoutes(app).filter((route) => !route.isMiddleware && route.method === "GET" && isPage(route.path)).map((route) => route.path);
  const filled = [...new Set(registered)].flatMap(eachChoice).flatMap((path) => photos.map((photo) => fill(path, photo)));
  const views = ["?fragment=1", "?tab=mine", "?sort=top", `?fragment=1&ids=${photos.join(",")}`, `#photo=${photos[0]}`].map((view) => `/e/${token}${view}`);
  const downloads = photos.map((photo) => `/e/${token}/photos/${photo}/original?download=1`);
  const cards = ["a6", "tent", "a4"].map((layout) => `/host/events/${id}/cards?layout=${layout}`);
  return [...new Set([...filled, ...views, ...downloads, ...cards, `/e/${token}/photos.zip?ids=${photos.join(",")}`])];
}

const favouritesPath = (event: Event) => `/host/events/${event.id}/favourites/${LIKER.slice(0, 13)}`;
const namesIn = (text: string) => [...new Set(text.match(new RegExp(`${MARK}_\\d+`, "g")))].sort();

describe.each(REVEALS)("with photos revealed %s", (reveal) => {
  it.each(VISITORS)("no page, file, zip or header shows %s a file name, but for the host's favourites", async (visitor) => {
    const event = events.get(reveal)!;
    const cookie = await cookieOf(visitor, event.token);
    const opened: string[] = [];
    for (const path of pathsOf(event)) {
      const { status, everything } = await send("GET", path, cookie);
      expect(status, path).toBeLessThan(500);
      if (status === 200) opened.push(path);
      const isTheOneException = visitor === "the host" && path === favouritesPath(event);
      if (!isTheOneException) expect(everything, path).not.toMatch(HIDDEN);
    }
    const seesPhotos = visitor === "the host" || visitor === "a guest who added the same photos" || (reveal === "now" && visitor !== "someone with only the link");
    const [first] = event.photos;
    const photoFiles = ["thumb", "display", "original"].map((kind) => `/e/${event.token}/photos/${first}/${kind}`);
    if (seesPhotos) expect(opened).toEqual(expect.arrayContaining([`/e/${event.token}`, `/e/${event.token}/photos.zip`, `/e/${event.token}/slideshow/photos`, ...photoFiles]));
    if (visitor === "the host") expect(opened).toEqual(expect.arrayContaining([`/host/events/${event.id}`, `/host/events/${event.id}/stats`, `/host/events/${event.id}/settings`, `/host/events/${event.id}/cover-photos`]));
  });

  it("only the host's page of one person's favourites has the names, and only of approved photos that person liked", async () => {
    const event = events.get(reveal)!;
    expect(pathsOf(event)).toContain(favouritesPath(event));
    const { results } = await env.DB.prepare("SELECT original_name FROM photos WHERE event_id = ? AND approved = 1 AND id IN (?, ?, ?)").bind(event.id, ...event.photos).all<{ original_name: string }>();
    const names = results.map((photo) => photo.original_name.replace(".jpg", "")).sort();
    expect(names).toHaveLength(2);
    for (const visitor of VISITORS) {
      const { status, everything } = await send("GET", favouritesPath(event), await cookieOf(visitor, event.token));
      expect([visitor, status]).toEqual([visitor, visitor === "the host" ? 200 : 404]);
      expect(namesIn(everything), visitor).toEqual(visitor === "the host" ? names : []);
    }
  });

  it.each(VISITORS)("no answer to an upload shows %s a file name", async (visitor) => {
    const event = events.get(reveal)!;
    const cookie = await cookieOf(visitor, event.token);
    const { form, bytes } = photoForm();
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const sizes = { type: "image/jpeg", original_bytes: "4", thumb_bytes: "4", display_bytes: "4", original_name: `${MARK}.jpg` };
    const direct = new FormData();
    for (const [name, value] of Object.entries(sizes)) direct.append(name, value);
    const answers = [
      await send("POST", `/e/${event.token}/photos`, cookie, form),
      await send("POST", `/e/${event.token}/photos/known`, cookie, JSON.stringify({ hash, album: "", originalName: `${MARK}.jpg` })),
      await send("POST", `/e/${event.token}/photos/direct`, cookie, direct, DIRECT),
    ];
    for (const { status, everything } of answers) {
      expect(status).toBeLessThan(500);
      expect(everything).not.toMatch(HIDDEN);
    }
    if (visitor === "the host") expect(answers.map(({ status }) => status)).toEqual([201, 200, 201]);
  });
});

it("a stored file carries no name of its own", async () => {
  const { id, photos } = events.get("now")!;
  for (const kind of ["original", "thumb", "display"]) {
    const file = await env.PHOTOS.head(`events/${id}/${photos[0]}/${kind}`);
    expect(JSON.stringify([file!.key, file!.httpMetadata, file!.customMetadata])).not.toMatch(HIDDEN);
  }
});

it("the sample event has no file names to show", async () => {
  const sample = Object.entries(SOURCE).filter(([path]) => path.includes("/features/demo/"));
  expect(sample.length).toBeGreaterThan(5);
  for (const [path, text] of sample) expect(text, path).not.toMatch(/original_name|originalName/);
});

it("only the upload code and the host's favourites touch the column, so no other page or email can read it by accident", () => {
  const touching = Object.entries(SOURCE).filter(([, text]) => text.includes("original_name")).map(([path]) => path.replace("../src/", ""));
  expect(touching.sort()).toEqual([
    "core/db-rows.generated.ts",
    "features/event-page/client/dom/photo-details.ts",
    "features/favourites/queries.ts",
    "features/photo-files/direct-upload.ts",
    "features/photo-files/pending/queries.ts",
    "features/photo-files/queries.ts",
    "features/photo-files/upload.ts",
  ]);
  const readsWholeRows = Object.entries(SOURCE).filter(([, text]) => /SELECT\s+(photos\.)?\*\s+FROM\s+photos\b|\bphotos\.\*/.test(text)).map(([path]) => path);
  expect(readsWholeRows).toEqual([]);
});
