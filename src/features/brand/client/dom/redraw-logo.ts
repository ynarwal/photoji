import { CARD_MAX_BYTES, CARD_SIZE, LOGO_BOX, LOGO_MAX_BYTES } from "../../logo";
import { cornerColour, drawnArea, fitInside, isSeeThrough, pickedLogoError, placeOnCard, platePadding, plateFor, type Size } from "../_logo-plan";

export type RedrawnLogo = { logo: File; card: File };
export type Redrawn = { ok: true; files: RedrawnLogo } | { ok: false; error: string };

type Encoding = { type: "image/png" | "image/jpeg"; quality?: number };

const WORKING_SIZE: Size = { width: 1200, height: 1200 };
const LOGO_ENCODINGS: Encoding[] = [{ type: "image/png" }, { type: "image/jpeg", quality: 0.9 }, { type: "image/jpeg", quality: 0.7 }, { type: "image/jpeg", quality: 0.5 }];
const CARD_ENCODINGS: Encoding[] = [{ type: "image/jpeg", quality: 0.85 }, { type: "image/jpeg", quality: 0.6 }];
const UNREADABLE = "This browser can’t open that picture. Try a PNG or JPEG.";
const TOO_DETAILED = "That picture is too detailed for a logo. Choose a simpler one.";

function canvasOf({ width, height }: Size): { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) throw new Error("This browser has no canvas");
  pen.imageSmoothingQuality = "high";
  return { canvas, pen };
}

async function encode(canvas: HTMLCanvasElement, encodings: Encoding[], maxBytes: number): Promise<Blob | null> {
  for (const { type, quality } of encodings) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    if (blob && blob.type === type && blob.size <= maxBytes) return blob;
  }
  return null;
}

function drawLogo(picture: ImageBitmap): { canvas: HTMLCanvasElement; ground: string } | null {
  const size = fitInside(picture, WORKING_SIZE);
  const working = canvasOf(size);
  working.pen.drawImage(picture, 0, 0, size.width, size.height);
  const pixels = working.pen.getImageData(0, 0, size.width, size.height);
  if (!isSeeThrough(pixels)) {
    const fitted = fitInside(size, LOGO_BOX);
    const { canvas, pen } = canvasOf(fitted);
    pen.drawImage(working.canvas, 0, 0, fitted.width, fitted.height);
    return { canvas, ground: cornerColour(pixels) };
  }
  const area = drawnArea(pixels);
  if (!area) return null;
  const ground = plateFor(pixels);
  const padding = platePadding(area);
  const padded = { width: area.width + 2 * padding, height: area.height + 2 * padding };
  const fitted = fitInside(padded, LOGO_BOX);
  const scale = fitted.width / padded.width;
  const inset = padding * scale;
  const { canvas, pen } = canvasOf(fitted);
  pen.fillStyle = ground;
  pen.fillRect(0, 0, fitted.width, fitted.height);
  pen.drawImage(working.canvas, area.left, area.top, area.width, area.height, inset, inset, fitted.width - 2 * inset, fitted.height - 2 * inset);
  return { canvas, ground };
}

function drawCard(logo: HTMLCanvasElement, ground: string): HTMLCanvasElement {
  const { canvas, pen } = canvasOf(CARD_SIZE);
  const place = placeOnCard(logo);
  pen.fillStyle = ground;
  pen.fillRect(0, 0, CARD_SIZE.width, CARD_SIZE.height);
  pen.drawImage(logo, place.left, place.top, place.width, place.height);
  return canvas;
}

export async function redrawLogo(picked: File): Promise<Redrawn> {
  const error = pickedLogoError(new Uint8Array(await picked.arrayBuffer()));
  if (error !== null) return { ok: false, error };
  const picture = await createImageBitmap(picked, { imageOrientation: "from-image" }).catch(() => null);
  if (!picture) return { ok: false, error: UNREADABLE };
  const drawn = drawLogo(picture);
  picture.close();
  if (!drawn) return { ok: false, error: "That picture is empty. Choose another." };
  const logo = await encode(drawn.canvas, LOGO_ENCODINGS, LOGO_MAX_BYTES);
  const card = await encode(drawCard(drawn.canvas, drawn.ground), CARD_ENCODINGS, CARD_MAX_BYTES);
  if (!logo || !card) return { ok: false, error: TOO_DETAILED };
  return { ok: true, files: { logo: new File([logo], "logo", { type: logo.type }), card: new File([card], "card", { type: card.type }) } };
}
