import { hashText } from "../pages/stylesheet";
import { contactSheetSvg } from "./contact-sheet";
import { crowdSvg } from "./crowd";
import { selfieSvg } from "./selfie";

const DRAW = { crowd: crowdSvg, sheet: contactSheetSvg, selfie: selfieSvg };
type Drawing = keyof typeof DRAW;
type DrawnFile = { url: string; svg: string };

const drawn = new Map<Drawing, DrawnFile>();

function drawnFile(name: Drawing): DrawnFile {
  const ready = drawn.get(name);
  if (ready) return ready;
  const svg = DRAW[name]();
  const file = { url: `/assets/${name}.${hashText(svg)}.svg`, svg };
  drawn.set(name, file);
  return file;
}

export function drawingUrl(name: Drawing): string {
  return drawnFile(name).url;
}

export const DRAWING_ROUTE = "/assets/:file{(?:crowd|sheet|selfie)\\.[0-9a-f]+\\.svg}";

export function drawingAt(path: string): string | null {
  const names: Drawing[] = ["crowd", "sheet", "selfie"];
  return names.map(drawnFile).find(({ url }) => url === path)?.svg ?? null;
}
