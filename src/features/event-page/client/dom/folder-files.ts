import { showNotice } from "../../../../client/dom/toast";
import { mapFewAtATime } from "../../../../client/_few-at-a-time";
import { folderNote, photosInFolder, readWholeFolder } from "../_folder-photos";

export const CANT_READ_FOLDER = "Couldn’t read that folder. Open it and drop the photos inside instead.";
const READ_AT_ONCE = 20;

const isFile = (entry: FileSystemEntry): entry is FileSystemFileEntry => entry.isFile;
const isFolder = (entry: FileSystemEntry): entry is FileSystemDirectoryEntry => entry.isDirectory;

function fileOf(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

function entriesIn(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = folder.createReader();
  return readWholeFolder(() => new Promise((resolve, reject) => reader.readEntries(resolve, reject)));
}

async function filesIn(entry: FileSystemEntry): Promise<File[]> {
  if (isFile(entry)) return [await fileOf(entry)];
  if (isFolder(entry)) return filesUnder(await entriesIn(entry));
  return [];
}

export async function filesUnder(entries: FileSystemEntry[]): Promise<File[]> {
  return (await mapFewAtATime(entries, READ_AT_ONCE, filesIn)).flat();
}

export function keepPhotos(files: File[]): File[] {
  const found = photosInFolder(files);
  const note = folderNote(found);
  if (note !== null) showNotice(note);
  return found.photos;
}
