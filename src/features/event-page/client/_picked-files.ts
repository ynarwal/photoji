export type PickedFile = { name: string; size: number; lastModified: number };

export function fileKey({ name, size, lastModified }: PickedFile): string {
  return `${size} ${lastModified} ${name}`;
}

// Leaves out files that are already waiting to be sent, and ones picked twice.
export function newFiles<T extends PickedFile>(picked: Iterable<T>, queued: PickedFile[]): T[] {
  const known = new Set(queued.map(fileKey));
  const files: T[] = [];
  for (const file of picked) {
    const key = fileKey(file);
    if (!known.has(key)) files.push(file);
    known.add(key);
  }
  return files;
}
