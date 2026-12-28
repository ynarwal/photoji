import { mkdir, open } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";

const TAIL_BYTES = 16;
const LONG_SIDE = 6000;
const SHORT_SIDE = 4000;

export async function cameraPhoto(page: Page, [width, height]: [number, number], faces: Buffer[] = []): Promise<Buffer> {
  const pictures = faces.map((face) => face.toString("base64"));
  const base64 = await page.evaluate(
    async ([width, height, pictures]) => {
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
      for (const [i, picture] of pictures.entries()) {
        const face = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
        const side = height / 4;
        context.drawImage(face, (width / pictures.length) * i + side / 2, height / 3, side, side);
      }
      const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
      const reader = new FileReader();
      const read = new Promise<string>((resolve) => (reader.onload = () => resolve(String(reader.result))));
      reader.readAsDataURL(blob);
      return (await read).split(",")[1]!;
    },
    [width, height, pictures] as const,
  );
  return Buffer.from(base64, "base64");
}

export async function makePhotoFolder(page: Page, folder: string, { count, bytes, faces }: { count: number; bytes: number; faces: Buffer[] }): Promise<number> {
  const isSmall = bytes < 1024 * 1024;
  const jpeg = await cameraPhoto(page, isSmall ? [1200, 800] : [LONG_SIDE, SHORT_SIDE], faces);
  await mkdir(folder, { recursive: true });
  for (let i = 0; i < count; i++) {
    const file = await open(join(folder, `IMG_${String(i).padStart(5, "0")}.jpg`), "w");
    await file.write(jpeg);
    await file.write(Buffer.from(String(i).padStart(TAIL_BYTES, "0")), 0, TAIL_BYTES, Math.max(jpeg.length, bytes - TAIL_BYTES));
    await file.close();
  }
  return jpeg.length;
}
