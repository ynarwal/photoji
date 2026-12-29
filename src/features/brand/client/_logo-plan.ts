import { OUR_COLOURS } from "../../../core/brand";
import { readImageHeader } from "../../../core/image-header";
import { contrastRatio } from "../../../core/theme";
import { CARD_SIZE } from "../logo";

export type Size = { width: number; height: number };
export type Box = Size & { left: number; top: number };
type Pixels = Size & { data: Uint8ClampedArray };

export const PICKED_MAX_BYTES = 10_000_000;
export const PICKED_MAX_SIDE = 8000;
export const WHITE = "#ffffff";
const DARK = OUR_COLOURS.dark.background;
const SEEN_ALPHA = 16;
const SOLID_ALPHA = 250;
const PLATE_MARGIN = 0.12;
const CARD_AREA: Size = { width: 560, height: 360 };

export function pickedLogoError(bytes: Uint8Array): string | null {
  if (bytes.length > PICKED_MAX_BYTES) return "That file is too big. Use a logo of 10 MB or less.";
  const header = readImageHeader(bytes);
  if (!header) return "Use a PNG, JPEG or WebP picture.";
  const { width, height } = header;
  if (width > PICKED_MAX_SIDE || height > PICKED_MAX_SIDE) return "That picture is too big. Use one up to 8,000 pixels wide or high.";
  return width < 1 || height < 1 ? "That picture is empty. Choose another." : null;
}

export function fitInside({ width, height }: Size, box: Size): Size {
  const scale = Math.min(1, box.width / width, box.height / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function isSeeThrough({ data }: Pixels): boolean {
  for (let at = 3; at < data.length; at += 4) if ((data[at] ?? 0) < SOLID_ALPHA) return true;
  return false;
}

export function drawnArea({ data, width, height }: Pixels): Box | null {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((data[(y * width + x) * 4 + 3] ?? 0) < SEEN_ALPHA) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

function hex(red: number, green: number, blue: number): string {
  return `#${[red, green, blue].map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

export function plateFor({ data }: Pixels): string {
  const readsOn = { white: 0, dark: 0 };
  for (let at = 0; at < data.length; at += 4) {
    const alpha = data[at + 3] ?? 0;
    if (alpha < SEEN_ALPHA) continue;
    const colour = hex(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0);
    const isBetterOnWhite = contrastRatio(colour, WHITE) >= contrastRatio(colour, DARK);
    readsOn[isBetterOnWhite ? "white" : "dark"] += alpha;
  }
  return readsOn.dark > readsOn.white ? DARK : WHITE;
}

export function cornerColour({ data }: Pixels): string {
  return hex(data[0] ?? 255, data[1] ?? 255, data[2] ?? 255);
}

export function platePadding({ height }: Size): number {
  return Math.round(height * PLATE_MARGIN);
}

export function placeOnCard(logo: Size): Box {
  const scale = Math.min(CARD_AREA.width / logo.width, CARD_AREA.height / logo.height);
  const width = Math.round(logo.width * scale);
  const height = Math.round(logo.height * scale);
  return { width, height, left: Math.round((CARD_SIZE.width - width) / 2), top: Math.round((CARD_SIZE.height - height) / 2) };
}
