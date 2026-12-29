export type ImageSize = { width: number; height: number };
export type ImageHeader = ImageSize & { type: "png" | "jpeg" | "webp" };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_HEADER_CHUNK = [0x49, 0x48, 0x44, 0x52];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];
const WEBP_LOSSY = [0x56, 0x50, 0x38, 0x20];
const WEBP_LOSSLESS = [0x56, 0x50, 0x38, 0x4c];
const WEBP_EXTENDED = [0x56, 0x50, 0x38, 0x58];
const WEBP_HEADER_BYTES = 30;
const FOURTEEN_BITS = 0x3fff;

export function startsWith(bytes: Uint8Array, offset: number, expected: number[]): boolean {
  return expected.every((byte, index) => bytes[offset + index] === byte);
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function pngSize(bytes: Uint8Array): ImageSize | null {
  const isPng = startsWith(bytes, 0, PNG_SIGNATURE) && startsWith(bytes, 12, PNG_HEADER_CHUNK) && bytes.length >= 24;
  if (!isPng) return null;
  const view = viewOf(bytes);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

// Reads the size from the first frame header, walking the segments before it.
export function jpegSize(bytes: Uint8Array): ImageSize | null {
  if (!startsWith(bytes, 0, [0xff, 0xd8])) return null;
  const view = viewOf(bytes);
  let offset = 2;
  while (offset + 9 <= bytes.length && bytes[offset] === 0xff) {
    const marker = view.getUint8(offset + 1);
    const isFrameHeader = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrameHeader) return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) };
    offset += 2 + view.getUint16(offset + 2);
  }
  return null;
}

export function webpSize(bytes: Uint8Array): ImageSize | null {
  const isWebp = startsWith(bytes, 0, RIFF) && startsWith(bytes, 8, WEBP) && bytes.length >= WEBP_HEADER_BYTES;
  if (!isWebp) return null;
  const view = viewOf(bytes);
  if (startsWith(bytes, 12, WEBP_EXTENDED)) {
    const threeBytes = (at: number) => view.getUint16(at, true) + (view.getUint8(at + 2) << 16);
    return { width: threeBytes(24) + 1, height: threeBytes(27) + 1 };
  }
  if (startsWith(bytes, 12, WEBP_LOSSLESS)) {
    const packed = view.getUint32(21, true);
    return { width: (packed & FOURTEEN_BITS) + 1, height: ((packed >>> 14) & FOURTEEN_BITS) + 1 };
  }
  if (!startsWith(bytes, 12, WEBP_LOSSY)) return null;
  return { width: view.getUint16(26, true) & FOURTEEN_BITS, height: view.getUint16(28, true) & FOURTEEN_BITS };
}

export function readImageHeader(bytes: Uint8Array): ImageHeader | null {
  const png = pngSize(bytes);
  if (png) return { type: "png", ...png };
  const jpeg = jpegSize(bytes);
  if (jpeg) return { type: "jpeg", ...jpeg };
  const webp = webpSize(bytes);
  return webp ? { type: "webp", ...webp } : null;
}
