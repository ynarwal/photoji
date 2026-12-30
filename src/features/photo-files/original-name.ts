import { HIDDEN_CHARACTERS } from "../../core/single-line";

const NAME_MAX = 255;

declare const PARSED: unique symbol;

export type OriginalName = string & { readonly [PARSED]: true };

function isFileName(name: string): name is OriginalName {
  const isFolder = name === "." || name === "..";
  const hasBrokenCharacter = /\p{Cs}/u.test(name);
  return name.trim() !== "" && !isFolder && !hasBrokenCharacter && name.length <= NAME_MAX;
}

// A name that is too long is dropped, not cut, since a cut name finds nothing on the photographer's computer.
export function parseOriginalName(value: unknown): OriginalName | null {
  if (typeof value !== "string") return null;
  const base = value.split(/[\\/]/).at(-1) ?? "";
  const name = base.replace(HIDDEN_CHARACTERS, "");
  return isFileName(name) ? name : null;
}
