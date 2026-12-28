import { showToast } from "../../../../client/dom/toast";
import { mapFewAtATime } from "../_few-at-a-time";
import { folderNote, photosInFolder, readWholeFolder } from "../_folder-photos";

const READ_AT_ONCE = 20;

function fileOf(entry: FileSystemFileEntry): Promise<File[]> {
  return new Promise((resolve) => entry.file((file) => resolve([file]), () => resolve([])));
}

function entriesIn(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = folder.createReader();
  return readWholeFolder(() => new Promise((resolve, reject) => reader.readEntries(resolve, reject)));
}

async function filesIn(entry: FileSystemEntry): Promise<File[]> {
  if (entry instanceof FileSystemFileEntry) return fileOf(entry);
  if (entry instanceof FileSystemDirectoryEntry) return filesUnder(await entriesIn(entry));
  return [];
}

export async function filesUnder(entries: FileSystemEntry[]): Promise<File[]> {
  return (await mapFewAtATime(entries, READ_AT_ONCE, filesIn)).flat();
}

export function keepPhotos(files: File[]): File[] {
  const found = photosInFolder(files);
  const note = folderNote(found);
  if (note !== null) showToast(note);
  return found.photos;
}
