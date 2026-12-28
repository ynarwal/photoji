// Reads when a photo was taken from the EXIF block in the first bytes of a JPEG or HEIC file.

export const EXIF_READ_BYTES = 128 * 1024;

export type PhotoDetails = { takenAt: number | null };
type Tiff = { view: DataView; start: number; little: boolean };

const EXIF_IFD_TAG = 0x8769;
const DATE_TIME_ORIGINAL_TAG = 0x9003;
const OFFSET_TIME_ORIGINAL_TAG = 0x9011;
const ASCII_TYPE = 2;
const DATE_PATTERN = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const OFFSET_PATTERN = /^([+-])(\d{2}):(\d{2})$/;
const EXIF_MARKER = [0x45, 0x78, 0x69, 0x66, 0, 0];
const LITTLE_TIFF = [0x49, 0x49, 0x2a, 0];
const BIG_TIFF = [0x4d, 0x4d, 0, 0x2a];

function indexOfBytes(bytes: Uint8Array, pattern: number[]): number {
  const last = bytes.length - pattern.length;
  for (let start = 0; start <= last; start++) {
    if (pattern.every((byte, i) => bytes[start + i] === byte)) return start;
  }
  return -1;
}

function readText(view: DataView, start: number, length: number): string {
  let text = "";
  for (let i = 0; i < length && start + i < view.byteLength; i++) {
    const code = view.getUint8(start + i);
    if (code === 0) break;
    text += String.fromCharCode(code);
  }
  return text;
}

// Returns the ASCII values of the wanted tags in one IFD, keyed by tag, plus the Exif IFD pointer.
function readIfd(view: DataView, tiff: number, ifd: number, little: boolean, wanted: number[]): { texts: Map<number, string>; exifIfd: number | null } {
  const texts = new Map<number, string>();
  let exifIfd: number | null = null;
  const entriesAt = tiff + ifd;
  if (entriesAt + 2 > view.byteLength) return { texts, exifIfd };
  const count = view.getUint16(entriesAt, little);
  for (let i = 0; i < count; i++) {
    const entry = entriesAt + 2 + i * 12;
    if (entry + 12 > view.byteLength) break;
    const tag = view.getUint16(entry, little);
    if (tag === EXIF_IFD_TAG) exifIfd = view.getUint32(entry + 8, little);
    if (!wanted.includes(tag)) continue;
    if (view.getUint16(entry + 2, little) !== ASCII_TYPE) continue;
    const length = view.getUint32(entry + 4, little);
    const start = length <= 4 ? entry + 8 : tiff + view.getUint32(entry + 8, little);
    texts.set(tag, readText(view, start, length));
  }
  return { texts, exifIfd };
}

// Epoch milliseconds, or null when the file has no readable date.
// Without OffsetTimeOriginal the camera's clock time is taken as UTC, so every guest sees the time the camera showed.
export function readTakenAt(buffer: ArrayBuffer): number | null {
  const found = findTiff(buffer);
  if (!found || found.start + 8 > buffer.byteLength) return null;
  const { view, start: tiff, little } = found;

  const first = readIfd(view, tiff, view.getUint32(tiff + 4, little), little, []);
  if (first.exifIfd === null) return null;
  const { texts } = readIfd(view, tiff, first.exifIfd, little, [DATE_TIME_ORIGINAL_TAG, OFFSET_TIME_ORIGINAL_TAG]);

  const date = DATE_PATTERN.exec(texts.get(DATE_TIME_ORIGINAL_TAG) ?? "");
  if (!date) return null;
  const [year, month, day, hour, minute, second] = date.slice(1).map(Number) as [number, number, number, number, number, number];
  const clockTime = Date.UTC(year, month - 1, day, hour, minute, second);

  const offset = OFFSET_PATTERN.exec(texts.get(OFFSET_TIME_ORIGINAL_TAG) ?? "");
  if (!offset) return clockTime;
  const offsetMinutes = Number(offset[2]) * 60 + Number(offset[3]);
  return clockTime - (offset[1] === "-" ? -1 : 1) * offsetMinutes * 60_000;
}

// A HEIC also lists its Exif item by name before the block itself, so only a marker followed by a TIFF header counts.
function findTiff(buffer: ArrayBuffer): Tiff | null {
  const bytes = new Uint8Array(buffer);
  for (const header of [LITTLE_TIFF, BIG_TIFF]) {
    const marker = indexOfBytes(bytes, [...EXIF_MARKER, ...header]);
    if (marker !== -1) return { view: new DataView(buffer), start: marker + EXIF_MARKER.length, little: header === LITTLE_TIFF };
  }
  return null;
}

export async function readPhotoDetails(file: Blob): Promise<PhotoDetails> {
  try {
    const head = await file.slice(0, EXIF_READ_BYTES).arrayBuffer();
    return { takenAt: readTakenAt(head) };
  } catch {
    return { takenAt: null };
  }
}
