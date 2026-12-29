import { mapFewAtATime } from "../../../../client/_few-at-a-time";

type ReadOnly = { mode: "read" };
type PickedFolder = { handle: FileSystemDirectoryHandle; album: string };

declare global {
  interface Window {
    showDirectoryPicker?(options: { mode: "read" | "readwrite"; id: string; startIn?: "pictures" }): Promise<FileSystemDirectoryHandle>;
  }
  interface DataTransferItem {
    getAsFileSystemHandle?(): Promise<FileSystemHandle | null>;
  }
  interface FileSystemDirectoryHandle {
    queryPermission?(access: ReadOnly): Promise<PermissionState>;
    requestPermission?(access: ReadOnly): Promise<PermissionState>;
  }
  interface DocumentEventMap {
    "folder-picked": CustomEvent<PickedFolder>;
  }
}

const READ_AT_ONCE = 20;
const READ_ONLY: ReadOnly = { mode: "read" };

export function canPickFolderHandle(): boolean {
  return typeof window.showDirectoryPicker === "function";
}

export async function pickFolderHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return (await window.showDirectoryPicker?.({ ...READ_ONLY, id: "photos" })) ?? null;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    throw error;
  }
}

export async function filesInFolder(folder: FileSystemDirectoryHandle): Promise<File[]> {
  const inside = [];
  for await (const entry of folder.values()) inside.push(entry);
  const files = await mapFewAtATime(inside, READ_AT_ONCE, async (entry) => (entry.kind === "file" ? [await entry.getFile()] : filesInFolder(entry)));
  return files.flat();
}

export async function mayReadFolder(folder: FileSystemDirectoryHandle): Promise<boolean> {
  return (await folder.queryPermission?.(READ_ONLY)) === "granted";
}

export async function askToReadFolder(folder: FileSystemDirectoryHandle): Promise<boolean> {
  return (await folder.requestPermission?.(READ_ONLY)) === "granted";
}

export function droppedHandles(items: DataTransferItemList): Promise<FileSystemHandle | null>[] {
  return [...items].filter((item) => item.kind === "file").map((item) => item.getAsFileSystemHandle?.().catch(() => null) ?? Promise.resolve(null));
}

export const isFolderHandle = (handle: FileSystemHandle | null): handle is FileSystemDirectoryHandle => handle?.kind === "directory";
