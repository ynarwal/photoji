export type FileNames = { copyText: string; copied: number; cannotSearch: string[]; missing: number };

function withoutExtension(fileName: string): string {
  return fileName.replace(/(?<=.)\.[a-z]\w{1,4}$/i, "");
}

// Lightroom Classic looks for each piece between spaces and commas on its own, ignores brackets, and gives ! and + a meaning.
function searchTerm(fileName: string): string | null {
  const name = withoutExtension(fileName);
  const lastPiece = name.split(/[\s,]+/).at(-1) ?? "";
  const hasSpecialMeaning = /[()]|^[!+]|\+$/.test(lastPiece);
  const hasNumber = lastPiece === name || /\d{3}$/.test(lastPiece);
  return hasNumber && !hasSpecialMeaning ? lastPiece : null;
}

export function namesForLightroom(fileNames: (string | null)[]): FileNames {
  const known = fileNames.filter((name) => name !== null);
  const namesWithTerm = new Map<string | null, number>();
  for (const term of [...new Set(known)].map(searchTerm)) namesWithTerm.set(term, (namesWithTerm.get(term) ?? 0) + 1);
  // An ending that several names share, like a year, would find the whole shoot.
  const canSearch = (name: string): boolean => {
    const term = searchTerm(name);
    const isWholeName = term === withoutExtension(name);
    return term !== null && (isWholeName || namesWithTerm.get(term) === 1);
  };
  const searchable = known.filter(canSearch);
  return {
    copyText: searchable.map(searchTerm).join(", "),
    copied: searchable.length,
    cannotSearch: known.filter((name) => !canSearch(name)),
    missing: fileNames.length - known.length,
  };
}
