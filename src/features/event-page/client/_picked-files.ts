type PickedFile = { name: string; size: number; lastModified: number };

// Leaves out files that are already waiting to be sent, and ones picked twice.
export function newFiles<T extends PickedFile>(picked: Iterable<T>, queued: PickedFile[]): T[] {
  const keyOf = ({ name, size, lastModified }: PickedFile) => `${size} ${lastModified} ${name}`;
  const known = new Set(queued.map(keyOf));
  const files: T[] = [];
  for (const file of picked) {
    const key = keyOf(file);
    if (!known.has(key)) files.push(file);
    known.add(key);
  }
  return files;
}
