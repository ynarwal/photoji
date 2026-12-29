import { brandColours } from "../../core/brand";
import { paletteCss } from "../../core/theme";

export const MODES = ["light", "dark"] as const;
export type Mode = (typeof MODES)[number];

export function previewStyle(colour: string | null, mode: Mode): string {
  const line = colour === null ? "transparent" : "var(--accent)";
  return `${paletteCss(brandColours(colour)[mode])} --preview-line: ${line};`;
}
