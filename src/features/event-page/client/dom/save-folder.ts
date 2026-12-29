import { fetchCopy } from "../../../../client/dom/fetch-copy";
import type { FolderWork } from "../_save-folder";

export function canWriteFolder(): boolean {
  return typeof window.showDirectoryPicker === "function" && "createWritable" in FileSystemFileHandle.prototype;
}

export async function pickFolderToFill(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return (await window.showDirectoryPicker?.({ mode: "readwrite", id: "save-photos", startIn: "pictures" })) ?? null;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    throw error;
  }
}

async function bytesOf(folder: FileSystemDirectoryHandle, name: string): Promise<number> {
  try {
    return (await (await folder.getFileHandle(name)).getFile()).size;
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotFoundError") return 0;
    throw error;
  }
}

export function folderWork(folder: FileSystemDirectoryHandle, photoUrl: (photo: { id: string }) => string): FolderWork<ReadableStream<Uint8Array>> {
  return {
    // The browser fills a file only once all of it has been written, so one with anything in it is whole.
    has: async (name) => (await bytesOf(folder, name)) > 0,
    // The browser would otherwise keep a second copy of the whole event in its cache.
    async fetch(photo, signal) {
      const copy = await fetchCopy(photoUrl(photo), "original-only", { signal, cache: "no-store" });
      if (typeof copy === "string") return copy;
      if (!copy.response.body) throw new Error("A photo came without its file.");
      return { body: copy.response.body };
    },
    async write(name, body, signal) {
      const file = await folder.getFileHandle(name, { create: true });
      try {
        await body.pipeTo(await file.createWritable(), { signal });
      } catch (error) {
        if ((await bytesOf(folder, name).catch(() => 1)) === 0) await folder.removeEntry(name).catch(() => {});
        throw error;
      }
    },
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}
