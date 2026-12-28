import { canPrepareInWorker, createWorkerPreparer } from "./prepare-in-worker";
import { createHeicLoader } from "../_heic-loader";
import { FileGone, isHeic, prepare as prepareFile, type Prepared, type Tools } from "../_prepare";
import { isReadable } from "./unsent-store";

function readImageSize(file: Blob): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

const loadHeic = createHeicLoader((url) => import(/* @vite-ignore */ url));

// Uses up to `workers` workers side by side. A worker starts on first use.
export function createPreparer(prepareWorkerUrl: string, heicUrl: string, workers: number): (file: File) => Promise<Prepared> {
  const browserTools: Tools = {
    createBitmap: (source, resize) =>
      createImageBitmap(source as ImageBitmapSource, {
        ...resize,
        imageOrientation: "from-image",
        ...(resize ? { resizeQuality: "high" } : {}),
      }),
    readSize: readImageSize,
    createCanvas: () => document.createElement("canvas"),
    decodeHeic: async (file) => (await loadHeic(heicUrl)).decodeHeic(file),
  };

  const free = canPrepareInWorker() ? Array.from({ length: workers }, () => createWorkerPreparer(prepareWorkerUrl, heicUrl)) : [];

  async function prepare(file: File): Promise<Prepared> {
    const prepareInWorker = free.shift();
    if (prepareInWorker) {
      try {
        const size = isHeic(file) ? null : await readImageSize(file);
        return await prepareInWorker(file, size);
      } catch {
        // Fall through to the main thread.
      } finally {
        free.unshift(prepareInWorker);
      }
    }
    return prepareFile(browserTools, file);
  }

  return async (file) => {
    try {
      return await prepare(file);
    } catch (error) {
      throw (await isReadable(file)) ? error : new FileGone();
    }
  };
}
