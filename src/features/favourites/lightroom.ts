export type FileNames = { copyText: string; copied: number; cannotSearch: string[]; missing: number };

// Lightroom Classic looks for each piece between spaces and commas on its own, ignores brackets, and gives ! and + a meaning.
function searchTerm(fileName: string): string | null {
  const name = fileName.replace(/(?<=.)\.[a-z]\w{1,4}$/i, "");
  const lastPiece = name.split(/[\s,]+/).at(-1) ?? "";
  const hasSpecialMeaning = /[()]|^[!+]|\+$/.test(lastPiece);
  const findsOnePhoto = lastPiece === name || /\d{3}$/.test(lastPiece);
  return findsOnePhoto && !hasSpecialMeaning ? lastPiece : null;
}

export function namesForLightroom(fileNames: (string | null)[]): FileNames {
  const known = fileNames.filter((name) => name !== null);
  const terms = known.map(searchTerm).filter((term) => term !== null);
  return {
    copyText: terms.join(", "),
    copied: terms.length,
    cannotSearch: known.filter((name) => searchTerm(name) === null),
    missing: fileNames.length - known.length,
  };
}
