import { guestId, isStudioOver } from "../../core/event";
import { hasStarted, triedOutMessage, TRY_OUT_PHOTOS } from "../../core/event-start";
import { guestIdSetCookie, signedGuestId } from "../../core/guest-id";
import type { OpenEvent } from "../../core/queries";
import { eventHost, actingName } from "../../core/host-session";
import { badRequest, requestCountry } from "../../core/html";
import { downloadName, IMAGE_TYPES, UPLOAD_LIMIT_WINDOW_MS } from "../../core/photos";
import { checkPhoto, emailHostAboutFlag } from "../ai-check";
import { canUpgrade, currencyFor, emailHostNearPhotoLimit, eventPrice, fullEventMessage, isNearPhotoLimit, PAID_PHOTOS, photoLimit, studioFullMessage, studioMonth, studioOverMessage } from "../plans";
import { STUDIO_BYTES } from "../../core/studio-room";
import { isStudioOn, onSaleFor } from "../../core/studio-sale";
import { looksLikeImage, OPENING_BYTES } from "./image-bytes";
import { parseOriginalName, type OriginalName } from "./original-name";
import { addUploader, countGuest, findCopy, freeRoom, roomTaken, storeNewPhoto, studioBytes, uploadChecks, type NewPhoto, type PhotoCopy, type Room, type UploadChecks } from "./queries";

export const PHOTO_MAX_BYTES = 25 * 1024 * 1024;

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const PIXEL_MAX = 100_000;
const TAKEN_AT_MIN = Date.UTC(2000, 0, 1);
const TAKEN_AT_FUTURE_MS = 24 * 60 * 60 * 1000;
export const UPLOAD_LIMIT = 500;
const GIVEN_UP_MAX = 100;
export const THUMB_MAX_BYTES = 2 * 1024 * 1024;
export const DISPLAY_MAX_BYTES = 5 * 1024 * 1024;
export const FORM_OVERHEAD_BYTES = 64 * 1024;
const UPLOAD_BODY_MAX_BYTES = PHOTO_MAX_BYTES + THUMB_MAX_BYTES + DISPLAY_MAX_BYTES + FORM_OVERHEAD_BYTES;

function logFlagEmailFailure(error: unknown): void {
  console.error(`flagged photo email failed: ${error instanceof Error ? error.message : "unknown error"}`);
}

function logLimitEmailFailure(error: unknown): void {
  console.error(`limit email failed: ${error instanceof Error ? error.message : "unknown error"}`);
}

function logGuestCountFailure(error: unknown): void {
  console.error(`guest not counted: ${error instanceof Error ? error.message : "unknown error"}`);
}

const NO_GUEST_ID_MESSAGE = "Reload the page to send your photos.";

type Sender = { isHost: boolean; name: string; existingGuestId: string | null };

// The person adding a photo, or the response that turns them away.
export async function parseSender(request: Request, env: Env, event: OpenEvent): Promise<Sender | Response> {
  const isHost = (await eventHost(request, env, event)) !== null;
  if (event.just_me === 1 && !isHost) return badRequest("Only the host can add photos to this event.", 403);
  const name = await actingName(request, env, event);
  if (!name) return badRequest("Enter your name first.", 403);
  // The host never counts as a guest, so their id needn't be signed.
  const existingGuestId = isHost ? guestId(request, event.share_token) : await signedGuestId(request, env, event);
  // The event page gives every guest a signed id, so a sender without one never opened it, or made their id up.
  if (!isHost && !existingGuestId) return badRequest(NO_GUEST_ID_MESSAGE, 403);
  return { isHost, name, existingGuestId };
}

// Only the photographer looks for a photo by its file name, so a guest's file name is never kept.
export function nameToKeep({ isHost }: Sender, value: unknown): OriginalName | null {
  return isHost ? parseOriginalName(value) : null;
}

// The phone names its uploads straight to storage that failed, so a photo sent again doesn't hold two places.
export async function freeGivenUpRoom(env: Env, event: OpenEvent, sender: Sender, form: FormData): Promise<void> {
  const ids = String(form.get("gave_up") ?? "").split(",", GIVEN_UP_MAX).filter((id) => id !== "");
  if (sender.existingGuestId && ids.length > 0) await freeRoom(env, event.id, sender.existingGuestId, ids);
}

export function refuseOverLimit(checks: UploadChecks): Response | null {
  if (checks.recent.n < UPLOAD_LIMIT) return null;
  return badRequest(`You’ve added ${UPLOAD_LIMIT} photos in the last hour. Please wait a little and try again.`, 429);
}

function refuseForRoom(env: Env, event: OpenEvent, { isHost }: Sender): Response {
  if (isStudioOver(event)) return badRequest(studioOverMessage(isHost, isStudioOn(env)), 403);
  return badRequest(hasStarted(event) ? fullEventMessage(event.plan, isHost, onSaleFor(event, isStudioOn(env))) : triedOutMessage(event, isHost), 403);
}

// A photo the event already has takes no more room, so it still goes in.
export function refuseFullEvent(env: Env, checks: UploadChecks, event: OpenEvent, sender: Sender): Response | null {
  if (checks.copy !== undefined) return null;
  const { limit } = roomFor(event);
  const hasRoomInEvent = limit === null || checks.recent.eventPhotos < limit;
  if (!hasRoomInEvent) return refuseForRoom(env, event, sender);
  return checks.recent.studioBytes < STUDIO_BYTES ? null : refuseForStorage(sender);
}

function refuseForStorage({ isHost }: Sender): Response {
  return badRequest(studioFullMessage(isHost), 403);
}

// For a photo that passed the check above, but found the last room taken when it was saved.
export async function refuseLateArrival(env: Env, event: OpenEvent, sender: Sender): Promise<Response> {
  return (await isStudioFull(env, event)) ? refuseForStorage(sender) : refuseForRoom(env, event, sender);
}

function studioOf(event: OpenEvent): number | null {
  return event.plan === "studio" && !isStudioOver(event) ? event.studio_id : null;
}

async function isStudioFull(env: Env, event: OpenEvent): Promise<boolean> {
  const studioId = studioOf(event);
  return studioId !== null && (await studioBytes(env, studioId, Date.now())) >= STUDIO_BYTES;
}

// The inserts hold to this limit, so photos sent together can't slip past the few that try an event out and start it early. It is worked out from the event's date, so they take nothing once that has changed.
export function roomFor(event: OpenEvent): Room {
  return { limit: mostPhotos(event), since: Date.now() - UPLOAD_LIMIT_WINDOW_MS, eventDate: event.event_date, studioId: studioOf(event), countsBytes: event.studio_id !== null };
}

function mostPhotos(event: OpenEvent): number | null {
  if (isStudioOver(event)) return 0;
  return hasStarted(event) ? photoLimit(event.plan) : TRY_OUT_PHOTOS;
}

export async function tellRoom(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const isHost = (await eventHost(request, env, event)) !== null;
  if (event.just_me === 1 && !isHost) return badRequest("Only the host can add photos to this event.", 403);
  const { limit, since } = roomFor(event);
  const headers = { "cache-control": "private, no-store" };
  const isRoomTheQuestion = limit !== null && !isStudioOver(event);
  if (!isRoomTheQuestion) return Response.json({ left: null, upgrade: null }, { headers });
  if (await isStudioFull(env, event)) return Response.json({ left: 0, upgrade: null, fullBecause: isHost ? studioFullMessage(isHost) : undefined }, { headers });
  const taken = await roomTaken(env, event.id, since);
  const left = Math.max(0, limit - taken);
  if (!hasStarted(event)) return Response.json({ left, upgrade: null, notStarted: triedOutMessage(event, isHost) }, { headers });
  const upgrade = isHost && canUpgrade(event.plan) ? upgradeFor(request, env, event, taken) : null;
  return Response.json({ left, upgrade }, { headers });
}

type Upgrade = { price: string; left: number; isMonthly: boolean };

function upgradeFor(request: Request, env: Env, event: OpenEvent, taken: number): Upgrade | null {
  const onSale = onSaleFor(event, isStudioOn(env));
  if (onSale === "nothing") return null;
  const currency = currencyFor(requestCountry(request));
  const isMonthly = onSale === "plan";
  return { price: isMonthly ? studioMonth(currency) : eventPrice(currency), left: Math.max(0, PAID_PHOTOS - taken), isMonthly };
}

export function refuseOtherEventsAlbum(checks: UploadChecks, event: OpenEvent): Response | null {
  const isOtherEventsAlbum = checks.album !== undefined && checks.album.event_id !== event.id;
  return isOtherEventsAlbum ? badRequest("Unknown album.") : null;
}

export async function uploadPhoto(request: Request, env: Env, ctx: Pick<ExecutionContext, "waitUntil">, event: OpenEvent): Promise<Response> {
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;

  const declaredBytes = Number(request.headers.get("content-length"));
  if (declaredBytes > UPLOAD_BODY_MAX_BYTES) return badRequest("Photos must be under 25 MB.", 413);

  const form = await request.formData();
  await freeGivenUpRoom(env, event, sender, form);
  const original = form.get("original");
  const thumb = form.get("thumb");
  const displayField = form.get("display");
  const display = displayField instanceof File ? displayField : null;
  const albumField = String(form.get("album") ?? "");
  const width = pixelCount(form.get("width"));
  const height = pixelCount(form.get("height"));
  const takenAt = takenAtMillis(form.get("taken_at"), Date.now());

  const hashable = original instanceof File && original.size > 0 && original.size <= PHOTO_MAX_BYTES;
  const contentHash = hashable ? await sha256Hex(original.stream()) : null;
  const limitGuestId = sender.isHost ? null : sender.existingGuestId;
  const checks = await uploadChecks(env, { eventId: event.id, studioId: studioOf(event), limitGuestId, since: Date.now() - UPLOAD_LIMIT_WINDOW_MS, albumId: albumField ? Number(albumField) : null, contentHash });

  const overLimit = refuseOverLimit(checks);
  if (overLimit) return overLimit;
  if (!(original instanceof File) || !(thumb instanceof File)) return badRequest("Missing photo.");
  if (!IMAGE_TYPES.has(original.type) || thumb.type !== "image/jpeg") return badRequest("Only images are allowed.", 415);
  if (display && display.type !== "image/jpeg") return badRequest("Only images are allowed.", 415);
  if (original.size === 0 || original.size > PHOTO_MAX_BYTES) return badRequest("Photos must be under 25 MB.", 413);
  if (thumb.size === 0 || thumb.size > THUMB_MAX_BYTES) return badRequest("Thumbnail is too large.", 413);
  if (display && (display.size === 0 || display.size > DISPLAY_MAX_BYTES)) return badRequest("Screen-sized copy is too large.", 413);
  if (!(await filesLookLikeImages([original, thumb, display]))) return badRequest("Only images are allowed.", 415);

  const refusal = refuseOtherEventsAlbum(checks, event) ?? refuseFullEvent(env, checks, event, sender);
  if (refusal) return refusal;

  // Browsers write a quote mark in a file's own name as %22, so the page sends the name on its own too.
  const originalName = nameToKeep(sender, form.get("original_name") ?? original.name);
  const upload: Upload = { id: crypto.randomUUID(), originalName, contentType: original.type, originalBytes: original.size, copyBytes: thumb.size + (display?.size ?? 0), contentHash, width, height, takenAt, readCopies: async () => [thumb, display ?? original] };
  return recordPhoto(env, ctx, event, sender, upload, checks, (photo) => storeNewPhoto(env, photo, { original, thumb, display }, roomFor(event)));
}

// Whether each file opens like the image type it was sent as. A missing file passes.
async function filesLookLikeImages(files: (Blob | null)[]): Promise<boolean> {
  const checks = files.map(async (file) => file === null || looksLikeImage(new Uint8Array(await file.slice(0, OPENING_BYTES).arrayBuffer()), file.type));
  return (await Promise.all(checks)).every(Boolean);
}

export type Upload = Pick<NewPhoto, "id" | "originalName" | "contentType" | "originalBytes" | "copyBytes" | "contentHash" | "width" | "height" | "takenAt"> & {
  // What the AI check looks at: the thumbnail and what opens full size.
  readCopies: () => Promise<Blob[]>;
};

// Every photo goes through here, however its files reached R2: plan limits, the host's approval, the AI check and duplicates.
export async function recordPhoto(
  env: Env,
  ctx: Pick<ExecutionContext, "waitUntil">,
  event: OpenEvent,
  sender: Sender,
  upload: Upload,
  checks: UploadChecks,
  store: (photo: NewPhoto) => Promise<PhotoCopy | "full" | null>,
): Promise<Response> {
  const { isHost, name, existingGuestId } = sender;
  const { readCopies, ...details } = upload;
  // The host may have removed the album since the guest opened the page. The photo still counts, without an album.
  const albumId = checks.album?.id ?? null;

  const pending = event.approval_required === 1 && !isHost;
  const gid = existingGuestId ?? crypto.randomUUID();
  const needsAiCheck = event.flag_photos === 1 && !isHost && !pending && !checks.copy;
  const aiCheck = needsAiCheck ? readCopies().then((copies) => checkPhoto(env, event.id, copies)) : Promise.resolve(null);
  const photo = { ...details, eventId: event.id, guestName: name, guestId: gid, albumId, pending, flag: aiCheck };
  const [stored] = await Promise.all([checks.copy ?? store(photo), isHost ? null : countGuest(env, event.id, gid).catch(logGuestCountFailure)]);
  if (stored === "full") return refuseLateArrival(env, event, sender);
  if (!stored && isNearPhotoLimit(event.plan, checks.recent.eventPhotos + 1)) ctx.waitUntil(emailHostNearPhotoLimit(env, event.id, event.plan).catch(logLimitEmailFailure));
  const filedIn = stored ? await addUploader(env, stored.id, event.id, gid, { albumId, originalName: upload.originalName }) : albumId;
  const flag = stored ? null : await aiCheck;
  if (flag) ctx.waitUntil(emailHostAboutFlag(env, event.id, flag).catch(logFlagEmailFailure));
  const id = stored?.id ?? upload.id;
  const isPending = stored ? stored.approved === 0 : pending || flag !== null;
  const contentType = stored?.content_type ?? upload.contentType;
  const created = Response.json({ id, pending: isPending, saveName: downloadName(event.name, id, contentType), ...inAlbum(filedIn) }, { status: 201 });
  if (!existingGuestId) created.headers.append("set-cookie", await guestIdSetCookie(env, event, gid));
  return created;
}

function inAlbum(albumId: number | null): { album?: string } {
  return albumId === null ? {} : { album: String(albumId) };
}

// Lets the page skip sending a file the event already has: the guest becomes an uploader of the stored copy.
export async function claimKnownPhoto(request: Request, env: Env, event: OpenEvent): Promise<Response> {
  const sender = await parseSender(request, env, event);
  if (sender instanceof Response) return sender;
  const { isHost, existingGuestId } = sender;

  const data: unknown = await request.json().catch(() => null);
  const hash = data && typeof data === "object" && "hash" in data ? data.hash : null;
  if (typeof hash !== "string" || !SHA256_HEX_PATTERN.test(hash)) return badRequest("Missing photo hash.");
  const album = data && typeof data === "object" && "album" in data ? data.album : null;
  const albumId = typeof album === "string" && /^\d{1,15}$/.test(album) ? Number(album) : null;
  const originalName = nameToKeep(sender, data && typeof data === "object" && "originalName" in data ? data.originalName : null);

  const copy = await findCopy(env, event.id, hash);
  if (!copy) return Response.json({ known: false });

  const gid = existingGuestId ?? crypto.randomUUID();
  const [filedIn] = await Promise.all([addUploader(env, copy.id, event.id, gid, { albumId, originalName }), isHost ? null : countGuest(env, event.id, gid)]);
  const found = Response.json({ known: true, id: copy.id, pending: copy.approved === 0, saveName: downloadName(event.name, copy.id, copy.content_type), ...inAlbum(filedIn) });
  if (!existingGuestId) found.headers.append("set-cookie", await guestIdSetCookie(env, event, gid));
  return found;
}

// A whole number from 1 to PIXEL_MAX, or null.
export function pixelCount(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,6}$/.test(value)) return null;
  const count = Number(value);
  return count >= 1 && count <= PIXEL_MAX ? count : null;
}

// Epoch milliseconds from the year 2000 to a day from now, or null.
export function takenAtMillis(value: unknown, now: number): number | null {
  if (typeof value !== "string" || !/^\d{1,16}$/.test(value)) return null;
  const millis = Number(value);
  const isInRange = millis >= TAKEN_AT_MIN && millis <= now + TAKEN_AT_FUTURE_MS;
  return isInRange ? millis : null;
}

export async function sha256Hex(data: ReadableStream<Uint8Array>): Promise<string> {
  const stream = new crypto.DigestStream("SHA-256");
  await data.pipeTo(stream);
  const digest = await stream.digest;
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
