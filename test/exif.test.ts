import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { imageBytes } from "./fake-images";
import { readPhotoDetails, readTakenAt } from "../src/features/event-page/client/_exif";
import { takenAtMillis } from "../src/features/photo-files/upload";
import { signedGuestCookie } from "./guest-cookie";

const ORIGIN = "https://example.com";
const TOKEN = "e".repeat(32);

function ascii(text: string): number[] {
  return [...text].map((c) => c.charCodeAt(0)).concat(0);
}

// A little-endian JPEG head: IFD0 holds only the Exif pointer; the Exif IFD holds the date and optional offset.
function jpegWithExif(date: string, offset: string | null): ArrayBuffer {
  const dateBytes = ascii(date);
  const offsetBytes = offset ? ascii(offset) : [];
  const entryCount = offset ? 2 : 1;
  const exifIfdAt = 8 + 2 + 12 + 4;
  const dateAt = exifIfdAt + 2 + entryCount * 12 + 4;
  const offsetAt = dateAt + dateBytes.length;
  const u16 = (n: number) => [n & 255, n >> 8];
  const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24];
  const entry = (tag: number, count: number, value: number) => [...u16(tag), ...u16(2), ...u32(count), ...u32(value)];
  const tiff = [
    ...ascii("II").slice(0, 2), ...u16(42), ...u32(8),
    ...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(exifIfdAt), ...u32(0),
    ...u16(entryCount), ...entry(0x9003, dateBytes.length, dateAt),
    ...(offset ? entry(0x9011, offsetBytes.length, offsetAt) : []),
    ...u32(0), ...dateBytes, ...offsetBytes,
  ];
  const app1 = [...ascii("Exif"), 0, ...tiff];
  const head = [0xff, 0xd8, 0xff, 0xe1, (app1.length + 2) >> 8, (app1.length + 2) & 255, ...app1, 0xff, 0xd9];
  return new Uint8Array(head).buffer;
}

it("reads the date and treats it as UTC when there is no offset", () => {
  const taken = readTakenAt(jpegWithExif("2026:06:01 18:30:15", null));
  expect(taken).toBe(Date.UTC(2026, 5, 1, 18, 30, 15));
});

it("applies OffsetTimeOriginal when present", () => {
  expect(readTakenAt(jpegWithExif("2026:06:01 18:30:15", "+02:00"))).toBe(Date.UTC(2026, 5, 1, 16, 30, 15));
  expect(readTakenAt(jpegWithExif("2026:06:01 18:30:15", "-05:30"))).toBe(Date.UTC(2026, 5, 1, 23, 60, 15));
});

it("returns null without usable EXIF", () => {
  expect(readTakenAt(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer)).toBeNull();
  expect(readTakenAt(jpegWithExif("not a date at all!", null))).toBeNull();
});

it("accepts times from 2000 to a day from now and nothing else", () => {
  const now = Date.UTC(2026, 5, 1);
  const DAY = 24 * 60 * 60 * 1000;
  expect(takenAtMillis(String(now - DAY), now)).toBe(now - DAY);
  expect(takenAtMillis(String(now + DAY), now)).toBe(now + DAY);
  expect(takenAtMillis(String(now + DAY + 1), now)).toBeNull();
  expect(takenAtMillis(String(Date.UTC(1999, 11, 31)), now)).toBeNull();
  expect(takenAtMillis(String(Date.UTC(2000, 0, 1)), now)).toBe(Date.UTC(2000, 0, 1));
  expect(takenAtMillis("abc", now)).toBeNull();
  expect(takenAtMillis(null, now)).toBeNull();
});

it("stores taken_at from an upload", async () => {
  await env.DB.prepare("INSERT OR IGNORE INTO events (host_email, name, event_date, share_token, created_at) VALUES ('h@example.com', 'Party', '2026-06-01', ?, ?)")
    .bind(TOKEN, Date.now())
    .run();
  const sendWith = async (takenAt: string | null) => {
    const body = new FormData();
    body.append("original", new File([imageBytes("image/jpeg", new TextEncoder().encode(crypto.randomUUID()))], "a.jpg", { type: "image/jpeg" }));
    body.append("thumb", new File([imageBytes("image/jpeg", new TextEncoder().encode("t"))], "t.jpg", { type: "image/jpeg" }));
    if (takenAt !== null) body.append("taken_at", takenAt);
    const res = await exports.default.fetch(`${ORIGIN}/e/${TOKEN}/photos`, { method: "POST", body, headers: { cookie: `guest_name=Zoe; ${await signedGuestCookie(TOKEN, crypto.randomUUID())}` } });
    const { id } = (await res.json()) as { id: string };
    return (await env.DB.prepare("SELECT taken_at FROM photos WHERE id = ?").bind(id).first<{ taken_at: number | null }>())!.taken_at;
  };
  const good = Date.UTC(2026, 5, 1, 18, 30);
  expect(await sendWith(String(good))).toBe(good);
  expect(await sendWith(null)).toBeNull();
  expect(await sendWith("5")).toBeNull();
});

type DatedJpeg = { bigEndian?: boolean; heicListing?: boolean };

const TAKEN = Date.UTC(2026, 5, 1, 18, 30, 15);

function datedJpeg({ bigEndian = false, heicListing = false }: DatedJpeg = {}): ArrayBuffer {
  const ordered = (bytes: number[]) => (bigEndian ? bytes.reverse() : bytes);
  const u16 = (n: number) => ordered([n & 255, n >> 8]);
  const u32 = (n: number) => ordered([n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24]);
  const ifd = (tag: number, type: number, count: number, value: number) => [...u16(1), ...u16(tag), ...u16(type), ...u32(count), ...u32(value), ...u32(0)];
  const ifdSize = 2 + 12 + 4;
  const exifAt = 8 + ifdSize;
  const dateBytes = ascii("2026:06:01 18:30:15");
  const byteOrder = bigEndian ? [0x4d, 0x4d] : [0x49, 0x49];
  const tiff = [...byteOrder, ...u16(42), ...u32(8), ...ifd(0x8769, 4, 1, exifAt), ...ifd(0x9003, 2, dateBytes.length, exifAt + ifdSize), ...dateBytes];
  const listing = heicListing ? [...ascii("infe"), ...ascii("Exif"), 0, 0, 0, 0x29] : [];
  return new Uint8Array([0xff, 0xd8, ...listing, ...ascii("Exif"), 0, ...tiff]).buffer;
}

it.each([
  ["little-endian", false],
  ["big-endian", true],
])("reads the date past the name a HEIC lists its Exif block under, in a %s file", (_, bigEndian) => {
  expect(readTakenAt(datedJpeg({ bigEndian, heicListing: true }))).toBe(TAKEN);
});

it("reads a file's details with its date", async () => {
  expect(await readPhotoDetails(new Blob([datedJpeg()]))).toEqual({ takenAt: TAKEN });
});

describe("a photo file that is damaged or cut short", () => {
  it("never throws, wherever the file ends", () => {
    const whole = new Uint8Array(datedJpeg());
    for (let length = 0; length < whole.length; length++) {
      const cut = whole.slice(0, length).buffer;
      expect(() => readTakenAt(cut), `cut at ${length}`).not.toThrow();
    }
  });

  it("has no date when its byte order is neither of the two real ones", () => {
    const bytes = new Uint8Array(datedJpeg({ bigEndian: true }));
    expect(readTakenAt(bytes.buffer)).toBe(TAKEN);
    bytes.set(ascii("XX").slice(0, 2), bytes.indexOf(0x4d));
    expect(readTakenAt(bytes.buffer)).toBeNull();
  });

  it("still uploads, with no details, when the phone can't read the file", async () => {
    const unreadable = { slice: () => ({ arrayBuffer: () => Promise.reject(new Error("NotReadableError")) }) } as unknown as Blob;
    expect(await readPhotoDetails(unreadable)).toEqual({ takenAt: null });
  });
});
