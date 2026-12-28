import { zipChunks, type ZipEntry } from "../core/zip-format";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  return crc;
});

export function crc32(crc: number, chunk: Uint8Array): number {
  let value = ~crc;
  for (const byte of chunk) value = (value >>> 8) ^ (CRC_TABLE[(value ^ byte) & 0xff] ?? 0);
  return ~value >>> 0;
}

const HELD_BYTES = 8 * 1024 * 1024;

export async function zipBlob(entries: ZipEntry[]): Promise<Blob> {
  const parts: Blob[] = [];
  let held: Uint8Array<ArrayBuffer>[] = [];
  let heldBytes = 0;
  for await (const chunk of zipChunks(entries, crc32)) {
    held.push(new Uint8Array(chunk));
    heldBytes += chunk.length;
    if (heldBytes < HELD_BYTES) continue;
    parts.push(new Blob(held));
    held = [];
    heldBytes = 0;
  }
  return new Blob([...parts, ...held], { type: "application/zip" });
}
