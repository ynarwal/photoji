import { selfieScore, toUnitLength } from "./_matcher";

export type ListedPhoto = { id: string; record: string | null };
export type EventFaces = { photos: ListedPhoto[]; next: string | null };

export const MOST_FACES = 128;

const VERSION = 1;
const HEADER_BYTES = 2;
const FACE_NUMBERS = 128;
const NONCE_BYTES = 12;
const SMALLEST_ROOM = 4;
const INT8_MAX = 127;
const OPENED_AT_ONCE = 100;

function roomFor(faces: number): number {
  let room = SMALLEST_ROOM;
  while (room < faces) room *= 2;
  return room;
}

function toInt8(face: Float32Array): Int8Array {
  const biggest = face.reduce((most, n) => Math.max(most, Math.abs(n)), 0);
  return Int8Array.from(face, (n) => Math.round((n / biggest) * INT8_MAX));
}

function packFaces(faces: readonly Float32Array[]): Uint8Array<ArrayBuffer> {
  const packed = new Uint8Array(HEADER_BYTES + roomFor(faces.length) * FACE_NUMBERS);
  packed.set([VERSION, faces.length]);
  faces.forEach((face, i) => packed.set(new Uint8Array(toInt8(face).buffer), HEADER_BYTES + i * FACE_NUMBERS));
  return packed;
}

function unpackFaces(packed: Uint8Array): Float32Array[] | null {
  const [version, count = 0] = packed;
  const isWhole = packed.length >= HEADER_BYTES + count * FACE_NUMBERS;
  if (version !== VERSION || !isWhole) return null;
  return Array.from({ length: count }, (_, i) => {
    const start = HEADER_BYTES + i * FACE_NUMBERS;
    return toUnitLength(Float32Array.from(new Int8Array(packed.slice(start, start + FACE_NUMBERS).buffer)));
  });
}

function belongsTo(eventId: number, photoId: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new TextEncoder().encode(`photoji faces ${VERSION} ${eventId} ${photoId}`));
}

export async function sealRecord(cipher: CryptoKey, eventId: number, photoId: string, faces: readonly Float32Array[]): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: belongsTo(eventId, photoId) }, cipher, packFaces(faces.slice(0, MOST_FACES)));
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(sealed)));
}

export async function openRecord(cipher: CryptoKey, eventId: number, photoId: string, record: string): Promise<Float32Array[] | null> {
  try {
    const bytes = Uint8Array.from(atob(record), (letter) => letter.charCodeAt(0));
    const algorithm = { name: "AES-GCM", iv: bytes.slice(0, NONCE_BYTES), additionalData: belongsTo(eventId, photoId) };
    return unpackFaces(new Uint8Array(await crypto.subtle.decrypt(algorithm, cipher, bytes.slice(NONCE_BYTES))));
  } catch {
    return null;
  }
}

export async function scoreRecords(cipher: CryptoKey, eventId: number, photos: readonly ListedPhoto[], selfies: readonly Float32Array[]): Promise<Map<string, number>> {
  const scores = new Map<string, number>();
  const scorePhoto = async ({ id, record }: ListedPhoto) => {
    const faces = record === null ? null : await openRecord(cipher, eventId, id, record);
    return faces && { id, score: Math.max(-1, ...faces.map((face) => selfieScore(selfies, face))) };
  };
  for (let start = 0; start < photos.length; start += OPENED_AT_ONCE) {
    const scored = await Promise.all(photos.slice(start, start + OPENED_AT_ONCE).map(scorePhoto));
    for (const photo of scored) if (photo) scores.set(photo.id, photo.score);
  }
  return scores;
}

function parseListedPhoto(entry: unknown): ListedPhoto | null {
  if (!Array.isArray(entry)) return null;
  const [id, record]: unknown[] = entry;
  const isListed = typeof id === "string" && (record === null || typeof record === "string");
  return isListed ? { id, record } : null;
}

export function parseEventFaces(value: unknown): EventFaces | null {
  const hasFields = typeof value === "object" && value !== null && "photos" in value && "next" in value;
  if (!hasFields || !Array.isArray(value.photos)) return null;
  const { next } = value;
  if (next !== null && typeof next !== "string") return null;
  const photos = value.photos.map(parseListedPhoto);
  const isAllListed = photos.every((photo) => photo !== null);
  return isAllListed ? { photos, next } : null;
}

export function parsePhotoIds(value: unknown): string[] | null {
  const photos: unknown = typeof value === "object" && value !== null && "photos" in value ? value.photos : null;
  const isIdList = (list: unknown): list is string[] => Array.isArray(list) && list.every((id) => typeof id === "string");
  return isIdList(photos) ? photos : null;
}
