import type { FaceCursor, SealedPhoto } from "./queries";

const MOST_AT_ONCE = 25;
const LONGEST_RECORD = 21_888;
const PHOTO_ID = /^[0-9a-f-]{36}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const CURSOR = /^(\d{1,15})-(\d{1,15})$/;

function parseSealedPhoto(value: unknown): SealedPhoto | null {
  const hasFields = typeof value === "object" && value !== null && "photoId" in value && "record" in value;
  if (!hasFields) return null;
  const { photoId, record } = value;
  const isPhotoId = typeof photoId === "string" && PHOTO_ID.test(photoId);
  const isRecord = typeof record === "string" && record.length <= LONGEST_RECORD && BASE64.test(record);
  return isPhotoId && isRecord ? { photoId, record } : null;
}

export function parseSealedPhotos(data: unknown): SealedPhoto[] | null {
  const list = typeof data === "object" && data !== null && "records" in data ? data.records : null;
  if (!Array.isArray(list) || list.length === 0 || list.length > MOST_AT_ONCE) return null;
  const sealed = list.map(parseSealedPhoto);
  return sealed.every((photo) => photo !== null) ? sealed : null;
}

export function parseCursor(text: string | null): FaceCursor | null {
  const match = CURSOR.exec(text ?? "");
  return match ? { createdAt: Number(match[1]), seq: Number(match[2]) } : null;
}

export function writeCursor({ createdAt, seq }: FaceCursor): string {
  return `${createdAt}-${seq}`;
}
