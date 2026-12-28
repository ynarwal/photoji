import { Hono, type Context } from "hono";
import { EVENT_BASE_PATH, HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { eventGate } from "../../core/access";
import { actingName, ownedEventGate, type OwnedEvent } from "../../core/host-session";
import type { OpenEvent } from "../../core/queries";
import { guestId, toHex } from "../../core/event";
import { badRequest, notFound } from "../../core/html";
import { renderPage } from "../../core/layout";
import { KEY_ID_PATTERN } from "../../core/face-key";
import { seesEveryone } from "../../core/reveal";
import { type FaceViewer, claimFaceKey, faceRecordsPage, guestFaces, guestFacesStatement, photosWithoutRecord, saveFaceOptin, saveFaceRecords, saveFaces } from "./queries";
import { parseCursor, parseSealedPhotos, writeCursor } from "./sealed-photos";
import { FacesTabParts } from "./found-section";
import { backToHostPage } from "../../core/host-pages";

export const routes = new Hono<AppEnv>();

const readJson = (c: Context): Promise<unknown> => c.req.json().catch(() => null);

routes.post(`${HOST_EVENT_BASE_PATH}/faces`, ownedEventGate(), (c) => setFaces(c.req.raw, c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/face-key`, ownedEventGate(), async (c) => claimKey(c.env, c.var.event, await readJson(c)));
routes.get(`${HOST_EVENT_BASE_PATH}/face-records`, ownedEventGate(), (c) => waitingPhotos(c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/face-records`, ownedEventGate(), async (c) => saveRecords(c.env, c.var.event, await readJson(c)));
routes.get(`${EVENT_BASE_PATH}/face-records`, eventGate(), (c) => faceRecords(c.req.raw, c.env, c.var.event));
routes.get(`${EVENT_BASE_PATH}/faces`, eventGate(), (c) => facesTab(c.req.raw, c.env, c.var.event));
routes.post(`${EVENT_BASE_PATH}/faces`, eventGate(), (c) => setGuestFaces(c.req.raw, c.env, c.var.event));

async function setFaces(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  if (!form) return badRequest("Invalid form.");
  await saveFaces(env, event.id, form.get("faces") === "1" ? 1 : 0);
  return backToHostPage(request, event.id);
}

function parseKeyId(data: unknown): string | null {
  const keyId = typeof data === "object" && data !== null && "keyId" in data ? data.keyId : null;
  return typeof keyId === "string" && KEY_ID_PATTERN.test(keyId) ? keyId : null;
}

async function claimKey(env: Env, event: OwnedEvent, data: unknown): Promise<Response> {
  const keyId = parseKeyId(data);
  if (!keyId) return badRequest("Send the key’s id.");
  const current = await claimFaceKey(env, event.id, keyId);
  return current ? Response.json({ keyId: current }) : notFound();
}

async function waitingPhotos(env: Env, event: OwnedEvent): Promise<Response> {
  if (event.faces_enabled !== 1) return notFound();
  return Response.json({ photos: await photosWithoutRecord(env, event.id) }, { headers: { "cache-control": "no-store" } });
}

async function saveRecords(env: Env, event: OwnedEvent, data: unknown): Promise<Response> {
  const keyId = parseKeyId(data);
  const sealed = parseSealedPhotos(data);
  if (!keyId || !sealed) return badRequest("Those aren’t face records.");
  const isSaved = await saveFaceRecords(env, event.id, keyId, sealed);
  return isSaved ? new Response(null, { status: 204 }) : badRequest("This event has another key, or face search is off.", 409);
}

async function etagOf(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return `"${toHex(new Uint8Array(digest).slice(0, 12))}"`;
}

async function faceViewer(request: Request, env: Env, event: OpenEvent): Promise<FaceViewer> {
  return { guestId: guestId(request, event.share_token) ?? "", seesEveryone: await seesEveryone(request, env, event) };
}

async function faceRecords(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const viewer = await faceViewer(request, env, event);
  const { enabled } = guestFaces(await guestFacesStatement(env, event.id, viewer).run());
  if (!enabled) return notFound();
  const { photos, next } = await faceRecordsPage(env, event.id, viewer, parseCursor(new URL(request.url).searchParams.get("after")));
  const text = JSON.stringify({ photos: photos.map(({ id, record }) => [id, record]), next: next && writeCursor(next) });
  const etag = await etagOf(text);
  const headers = { "cache-control": "private, no-cache", vary: "cookie", etag };
  const sentTags = (request.headers.get("if-none-match") ?? "").split(",").map((tag) => tag.trim().replace(/^W\//, ""));
  if (sentTags.includes(etag)) return new Response(null, { status: 304, headers });
  return new Response(text, { headers: { ...headers, "content-type": "application/json" } });
}

export function showsOwnPhotosFirst({ just_me }: Pick<OpenEvent, "just_me">, isHost: boolean): boolean {
  return just_me === 1 && !isHost;
}

export function asksForName({ just_me }: Pick<OpenEvent, "just_me">): boolean {
  return just_me !== 1;
}

// The tab and its section for a guest who gave their name after the page loaded.
async function facesTab(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const { enabled, opted } = guestFaces(await guestFacesStatement(env, event.id, await faceViewer(request, env, event)).run());
  if (!enabled) return notFound();
  const mustGiveName = asksForName(event) && (await actingName(request, env, event)) === null;
  if (mustGiveName) return badRequest("Enter your name first.", 403);
  return renderPage(FacesTabParts({ event, opted, isFirst: false }));
}

async function setGuestFaces(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const gid = guestId(request, event.share_token);
  if (!gid) return badRequest("Open the event page first.", 403);
  const data: unknown = await request.json().catch(() => null);
  const optin = data && typeof data === "object" && "optin" in data ? data.optin : null;
  if (typeof optin !== "boolean") return badRequest("Say whether to opt in.");
  const isSaved = await saveFaceOptin(env, event.id, gid, optin);
  return isSaved ? new Response(null, { status: 204 }) : notFound();
}
