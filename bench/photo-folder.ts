import { mkdir, open } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";

const TAIL_BYTES = 16;
const LONG_SIDE = 6000;
const SHORT_SIDE = 4000;

// A 24 megapixel JPEG with enough detail that decoding it costs what a camera's photo does.
async function cameraPhoto(page: Page, [width, height]: [number, number]): Promise<Buffer> {
  const base64 = await page.evaluate(
    async ([width, height]) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d")!;
      const sky = context.createLinearGradient(0, 0, width, height);
      sky.addColorStop(0, "#26405f");
      sky.addColorStop(1, "#e8c9a0");
      context.fillStyle = sky;
      context.fillRect(0, 0, width, height);
      for (let i = 0; i < 6000; i++) {
        context.fillStyle = `hsl(${(i * 47) % 360} 60% ${30 + (i % 50)}% / 0.5)`;
        context.beginPath();
        context.arc((i * 7919) % width, (i * 104729) % height, 5 + (i % 90), 0, Math.PI * 2);
        context.fill();
      }
      const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
      const reader = new FileReader();
      const read = new Promise<string>((resolve) => (reader.onload = () => resolve(String(reader.result))));
      reader.readAsDataURL(blob);
      return (await read).split(",")[1]!;
    },
    [width, height] as const,
  );
  return Buffer.from(base64, "base64");
}

// Real files on disk. Each is one JPEG, a hole up to the wanted size, and a tail of its own, so 2,000 of 10 MB take far less room than 20 GB but read back whole.
export async function makePhotoFolder(page: Page, folder: string, { count, bytes }: { count: number; bytes: number }): Promise<number> {
  const isSmall = bytes < 1024 * 1024;
  const jpeg = await cameraPhoto(page, isSmall ? [1200, 800] : [LONG_SIDE, SHORT_SIDE]);
  await mkdir(folder, { recursive: true });
  for (let i = 0; i < count; i++) {
    const file = await open(join(folder, `IMG_${String(i).padStart(5, "0")}.jpg`), "w");
    await file.write(jpeg);
    await file.write(Buffer.from(String(i).padStart(TAIL_BYTES, "0")), 0, TAIL_BYTES, Math.max(jpeg.length, bytes - TAIL_BYTES));
    await file.close();
  }
  return jpeg.length;
}
