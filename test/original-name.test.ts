import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { CONFIRM_NAME_FIELD } from "../src/core/host-pages";
import { hashToken } from "../src/core/host-session";
import { photoDetails } from "../src/features/event-page/client/dom/photo-details";
import { prepare } from "../src/features/event-page/client/_prepare";
import { parseUnsent, UNSENT_VERSION } from "../src/features/event-page/client/_unsent";
import { photoFiles } from "../src/features/photo-files";
import { parseOriginalName } from "../src/features/photo-files/original-name";
import worker from "../src/index";
import { imageBytes } from "./fake-images";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const HOST_EMAIL = "names@example.com";
const HOST_ID = "aaaaaaaa-1111-1111-1111-111111111111";
const GUEST_ID = "bbbbbbbb-2222-2222-2222-222222222222";
const DAY_MS = 24 * 60 * 60 * 1000;
const DIRECT: Env = { ...env, FEATURE_FLAG_PRESIGNED_URLS: "on", R2_BUCKET_URL: "https://account.r2.example/bucket", R2_ACCESS_KEY_ID: "key-id", R2_SECRET_ACCESS_KEY: "secret" };

const THUMB = imageBytes("image/jpeg", [5]);
const DISPLAY = imageBytes("image/jpeg", [6, 7]);

let token = "";
let eventId = 0;
let host = "";
let guest = "";
let nextPhoto = 0;

const newPhoto = () => imageBytes("image/jpeg", [++nextPhoto >> 8, nextPhoto & 255]);

async function addEvent(): Promise<{ token: string; id: number }> {
  const shareToken = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Wedding', '2026-06-01', ?, ?) RETURNING id")
    .bind(HOST_EMAIL, shareToken, Date.now())
    .first<{ id: number }>();
  return { token: shareToken, id: row!.id };
}

beforeEach(async () => {
  ({ token, id: eventId } = await addEvent());
  await env.DB.prepare("INSERT OR REPLACE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken("names-session"), HOST_EMAIL, Date.now() + DAY_MS).run();
  host = `session=names-session; guest_id_${token}=${HOST_ID}`;
  guest = `guest_name=Gia; ${await signedGuestCookie(token, GUEST_ID)}`;
});

async function call(path: string, cookie: string, body: BodyInit | null, withEnv: Env = env): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`${ORIGIN}/e/${token}${path}`, { method: "POST", headers: { cookie }, body, redirect: "manual" }), withEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

const idIn = async (response: Response, status = 201): Promise<string> => {
  expect(response.status).toBe(status);
  return ((await response.json()) as { id: string }).id;
};

function photoForm(photo: Uint8Array<ArrayBuffer>, fileName: string, sentName?: string): FormData {
  const form = new FormData();
  if (sentName !== undefined) form.append("original_name", sentName);
  form.append("original", new File([photo], fileName, { type: "image/jpeg" }));
  form.append("thumb", new File([THUMB], "thumb.jpg", { type: "image/jpeg" }));
  form.append("display", new File([DISPLAY], "display.jpg", { type: "image/jpeg" }));
  return form;
}

const upload = async (cookie: string, photo: Uint8Array<ArrayBuffer>, fileName: string, sentName?: string) => idIn(await call("/photos", cookie, photoForm(photo, fileName, sentName)));

async function startDirect(cookie: string, photo: Uint8Array<ArrayBuffer>, name: string | null): Promise<string> {
  const form = new FormData();
  const fields = { type: "image/jpeg", original_bytes: String(photo.length), thumb_bytes: String(THUMB.length), display_bytes: String(DISPLAY.length), ...(name === null ? {} : { original_name: name }) };
  for (const [field, value] of Object.entries(fields)) form.append(field, value);
  const id = await idIn(await call("/photos/direct", cookie, form, DIRECT));
  for (const [kind, bytes] of Object.entries({ original: photo, thumb: THUMB, display: DISPLAY })) await env.PHOTOS.put(`events/${eventId}/${id}/${kind}`, bytes);
  return id;
}

const finishDirect = async (cookie: string, id: string) => idIn(await call(`/photos/direct/${id}`, cookie, null, DIRECT));

async function claim(cookie: string, photo: Uint8Array<ArrayBuffer>, originalName: unknown): Promise<unknown> {
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", photo))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const response = await call("/photos/known", cookie, JSON.stringify({ hash, album: "", originalName }));
  expect(response.status).toBe(200);
  return response.json();
}

const nameIn = (table: "photos" | "pending_uploads", id: string) => env.DB.prepare(`SELECT original_name FROM ${table} WHERE id = ?`).bind(id).first();
const named = (name: string | null) => ({ original_name: name });

describe("a file name", () => {
  it.each([
    ["DSC_0412.jpg", "DSC_0412.jpg"],
    ["Ana & Theo  (12 of 40) “first”.JPG", "Ana & Theo  (12 of 40) “first”.JPG"],
    ["結婚式 01.jpg", "結婚式 01.jpg"],
    ["💍 rings.jpg", "💍 rings.jpg"],
    ["Wedding/Best/DSC_1.jpg", "DSC_1.jpg"],
    ["C:\\fakepath\\DSC_2.jpg", "DSC_2.jpg"],
    ["../../etc/DSC_3.jpg", "DSC_3.jpg"],
    ["DSC\u0000_4\r\n.jpg\u007f", "DSC_4.jpg"],
    ["DSC\u202egpj.exe", "DSCgpj.exe"],
    ["a".repeat(251) + ".jpg", "a".repeat(251) + ".jpg"],
  ])("%j is kept as %j", (sent, kept) => {
    expect(parseOriginalName(sent)).toBe(kept);
  });

  it.each([undefined, null, 7, {}, "", "   ", "\u0000\u0007", "Wedding/", ".", "..", "DSC\ud800.jpg", "a".repeat(252) + ".jpg"])("%j can't be used", (sent) => {
    expect(parseOriginalName(sent)).toBeNull();
  });
});

describe("what the page sends", () => {
  const tools = {
    createBitmap: async () => ({ width: 4, height: 3, close() {} }),
    readSize: async () => null,
    createCanvas: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob: (done: (blob: Blob) => void) => done(new Blob(["x"])) }),
    decodeHeic: async () => ({}),
  };
  const sentName = async (file: File) => photoDetails({ prepared: await prepare(tools, file), album: "", details: { takenAt: null } }).get("original_name");

  it("is the file's own name, and a HEIC photo keeps its base name as a JPG", async () => {
    expect(await sentName(new File(["x"], "DSC_0412.JPG", { type: "image/jpeg" }))).toBe("DSC_0412.JPG");
    expect(await sentName(new File(["x"], "IMG_4821.HEIC", { type: "image/heic" }))).toBe("IMG_4821.jpg");
    expect(await sentName(new File(["x"], "Ana.and.Theo.heic", { type: "" }))).toBe("Ana.and.Theo.jpg");
  });

  it("is the same for a photo kept in the browser and sent after the page is opened again", async () => {
    const file = new File(["x"], "IMG_4821.HEIC", { type: "image/heic" });
    const kept = { v: UNSENT_VERSION, id: 1, token: "t", file, album: "", prepared: await prepare(tools, file) };
    const copiesLost = { ...kept, prepared: null };
    expect(parseUnsent(kept)?.prepared?.originalName).toBe("IMG_4821.jpg");
    expect(await sentName(parseUnsent(copiesLost)!.file)).toBe("IMG_4821.jpg");
  });
});

describe("a photo sent through the server", () => {
  it("keeps the host's file name", async () => {
    expect(await nameIn("photos", await upload(host, newPhoto(), "DSC_0412.jpg"))).toEqual(named("DSC_0412.jpg"));
  });

  it("goes by the name sent on its own, which browsers don't escape", async () => {
    expect(await nameIn("photos", await upload(host, newPhoto(), "5%22 print.jpg", '5" print.jpg'))).toEqual(named('5" print.jpg'));
  });

  it("keeps no name for a guest's file", async () => {
    expect(await nameIn("photos", await upload(guest, newPhoto(), "Gia Rossi.jpg", "Gia Rossi.jpg"))).toEqual(named(null));
  });

  it("is saved without a name when the name can't be used", async () => {
    expect(await nameIn("photos", await upload(host, newPhoto(), "a.jpg", "x".repeat(4000)))).toEqual(named(null));
    expect(await nameIn("photos", await upload(host, newPhoto(), "a.jpg", "\u0007"))).toEqual(named(null));
  });
});

describe("a photo sent straight to storage", () => {
  it("keeps the host's file name from start to finish", async () => {
    const id = await startDirect(host, newPhoto(), "Folder/DSC_0500.jpg");
    expect(await nameIn("pending_uploads", id)).toEqual(named("DSC_0500.jpg"));
    expect(await finishDirect(host, id)).toBe(id);
    expect(await nameIn("photos", id)).toEqual(named("DSC_0500.jpg"));
    expect(await nameIn("pending_uploads", id)).toBeNull();
  });

  it("never notes down a guest's file name, even while it is on its way", async () => {
    const id = await startDirect(guest, newPhoto(), "Gia Rossi.jpg");
    expect(await nameIn("pending_uploads", id)).toEqual(named(null));
    await finishDirect(guest, id);
    expect(await nameIn("photos", id)).toEqual(named(null));
  });

  it.each([null, "", "x".repeat(4000)])("is saved without a name when the page sends %j", async (name) => {
    const id = await startDirect(host, newPhoto(), name);
    await finishDirect(host, id);
    expect(await nameIn("photos", id)).toEqual(named(null));
  });
});

describe("a photo the event already has", () => {
  const nameless = async (photo: Uint8Array<ArrayBuffer>) => upload(guest, photo, "guest.jpg");

  it("gets the host's file name when the host claims it", async () => {
    const photo = newPhoto();
    const id = await nameless(photo);
    expect(await claim(host, photo, "Best/DSC_0601.jpg")).toMatchObject({ known: true, id });
    expect(await nameIn("photos", id)).toEqual(named("DSC_0601.jpg"));
  });

  it("gets it when the host sends the whole file again, through the server or straight to storage", async () => {
    const [first, second] = [newPhoto(), newPhoto()];
    const [firstId, secondId] = [await nameless(first), await nameless(second)];
    expect(await upload(host, first, "DSC_0602.jpg")).toBe(firstId);
    expect(await finishDirect(host, await startDirect(host, second, "DSC_0603.jpg"))).toBe(secondId);
    expect(await nameIn("photos", firstId)).toEqual(named("DSC_0602.jpg"));
    expect(await nameIn("photos", secondId)).toEqual(named("DSC_0603.jpg"));
  });

  it("keeps the name it has, whoever sends it next", async () => {
    const photo = newPhoto();
    const id = await upload(host, photo, "DSC_0604.jpg");
    await claim(host, photo, "copy of DSC_0604.jpg");
    await upload(host, photo, "another.jpg");
    await claim(guest, photo, "guest.jpg");
    await claim(host, photo, null);
    expect(await nameIn("photos", id)).toEqual(named("DSC_0604.jpg"));
  });

  it("gets no name from a guest, or from a name that can't be used, and is claimed all the same", async () => {
    const photo = newPhoto();
    const id = await nameless(photo);
    expect(await claim(guest, photo, "Gia Rossi.jpg")).toMatchObject({ known: true, id });
    for (const name of [undefined, 12, "", "DSC\ud800.jpg"]) expect(await claim(host, photo, name)).toMatchObject({ known: true, id });
    expect(await nameIn("photos", id)).toEqual(named(null));
  });

  it("changes nothing in another event with the same photo", async () => {
    const photo = newPhoto();
    const elsewhere = await nameless(photo);
    ({ token, id: eventId } = await addEvent());
    host = `session=names-session; guest_id_${token}=${HOST_ID}`;
    guest = `guest_name=Gia; ${await signedGuestCookie(token, GUEST_ID)}`;
    const here = await nameless(photo);
    await claim(host, photo, "DSC_0605.jpg");
    expect(await nameIn("photos", here)).toEqual(named("DSC_0605.jpg"));
    expect(await nameIn("photos", elsewhere)).toEqual(named(null));
  });
});

describe("a name goes with its photo", () => {
  const namesLeft = async () => {
    const rows = await env.DB.prepare("SELECT original_name FROM photos WHERE event_id = ?1 AND original_name IS NOT NULL UNION ALL SELECT original_name FROM pending_uploads WHERE event_id = ?1 AND original_name IS NOT NULL").bind(eventId).all();
    return rows.results.length;
  };

  it("when the photo is deleted, even if its files have to wait for the night", async () => {
    const id = await upload(host, newPhoto(), "DSC_0701.jpg");
    const bucket = env.PHOTOS;
    const storageDown: Env = { ...env, PHOTOS: new Proxy(bucket, { get: (target, key) => (key === "delete" ? () => Promise.reject(new Error("storage is down")) : Reflect.get(target, key).bind(target)) }) };
    expect(await namesLeft()).toBe(1);
    expect((await call(`/photos/${id}/delete`, host, null, storageDown)).status).toBe(204);
    expect(await nameIn("pending_uploads", id)).toEqual(named(null));
    expect(await namesLeft()).toBe(0);
  });

  it("when the event is deleted, with uploads still on their way", async () => {
    await upload(host, newPhoto(), "DSC_0702.jpg");
    await startDirect(host, newPhoto(), "DSC_0703.jpg");
    expect(await namesLeft()).toBe(2);
    const ctx = createExecutionContext();
    const deleted = await worker.fetch(new Request(`${ORIGIN}/host/events/${eventId}/delete`, { method: "POST", headers: { cookie: host }, body: new URLSearchParams({ [CONFIRM_NAME_FIELD]: "Wedding" }), redirect: "manual" }), env, ctx);
    await waitOnExecutionContext(ctx);
    expect(deleted.status).toBe(303);
    expect(await namesLeft()).toBe(0);
  });

  it("when an upload is never finished", async () => {
    const id = await startDirect(host, newPhoto(), "DSC_0704.jpg");
    await env.DB.prepare("UPDATE pending_uploads SET created_at = ? WHERE id = ?").bind(Date.now() - 3 * DAY_MS, id).run();
    await photoFiles.scheduled!(env);
    expect(await nameIn("pending_uploads", id)).toBeNull();
  });
});

it("is on the privacy page's list of what we store, which says guests never see it", async () => {
  const page = await (await worker.fetch(new Request(`${ORIGIN}/privacy`), env, createExecutionContext())).text();
  expect(page.replace(/\s+/g, " ")).toContain(
    "<li>The file names of photos the host adds, like DSC_0412.jpg, so a photo can be matched to the file on the host’s computer. Guests never see them, and we don’t keep the names of guests’ files. Each name is deleted with its photo.</li>",
  );
});
