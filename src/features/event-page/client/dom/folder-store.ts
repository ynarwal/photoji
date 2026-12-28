import type { FolderJob } from "../_folder-job";

const FOLDERS = "folders";
const SENT = "sent";

export type Folder = FolderJob<FileSystemDirectoryHandle>;
type SentRow = { token: string; key: string; photoId: string };

function openFolderDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open("photoji-folders", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(FOLDERS, { keyPath: "id" });
        request.result.createObjectStore(SENT, { keyPath: ["token", "key"] });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

// Remembers which folders are still uploading and which photos this browser has sent. Never the photos themselves.
export function createFolderStore(token: string) {
  const opened = openFolderDb();

  async function run<T>(mode: IDBTransactionMode, name: string, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
    const db = await opened;
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(name, mode);
        const request = act(tx.objectStore(name));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function saveFolder(folder: Folder): Promise<boolean> {
    return (await run("readwrite", FOLDERS, (store) => store.put(folder))) !== null;
  }

  async function readFolders(): Promise<Folder[]> {
    const all: Folder[] = (await run("readonly", FOLDERS, (store) => store.getAll())) ?? [];
    return all.filter((folder) => folder.token === token);
  }

  async function forgetFolder(id: string): Promise<void> {
    await run("readwrite", FOLDERS, (store) => store.delete(id));
  }

  async function rememberSent(key: string, photoId: string): Promise<void> {
    const row: SentRow = { token, key, photoId };
    await run("readwrite", SENT, (store) => store.put(row));
  }

  async function forgetSent(key: string): Promise<void> {
    await run("readwrite", SENT, (store) => store.delete([token, key]));
  }

  async function readSent(): Promise<Map<string, string>> {
    const rows: SentRow[] = (await run("readonly", SENT, (store) => store.getAll(IDBKeyRange.bound([token], [token, []])))) ?? [];
    return new Map(rows.map(({ key, photoId }) => [key, photoId]));
  }

  return { saveFolder, readFolders, forgetFolder, rememberSent, forgetSent, readSent };
}
