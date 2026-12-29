import { BIRTHDAY } from "./drawings/birthday";
import { CONFERENCE } from "./drawings/conference";
import { RACE } from "./drawings/race";
import { SCENES } from "./drawings/scenes";
import { STREET } from "./drawings/street";
import { TRIP } from "./drawings/trip";
import { WEDDING_DAY } from "./drawings/wedding-day";
import { WEDDING_PARTY } from "./drawings/wedding-party";
import { WORK } from "./drawings/work";
import type { Drawing, Drawings } from "./drawings/brush";
import type { SamplePhoto } from "./sample-kinds";

const DRAWINGS: Drawings = { ...WEDDING_DAY, ...WEDDING_PARTY, ...BIRTHDAY, ...RACE, ...CONFERENCE, ...TRIP, ...WORK, ...STREET };

type View = { left: number; top: number; width: number; height: number };

const VIEWS: Record<SamplePhoto["shape"], View> = {
  wide: { left: -233, top: 0, width: 1066, height: 600 },
  landscape: { left: -100, top: 0, width: 800, height: 600 },
  portrait: { left: 0, top: -100, width: 600, height: 800 },
};

const SOFT = `<filter id="soft"><feGaussianBlur stdDeviation="6"/></filter>`;

function drawnSvg({ defs, body }: Drawing, { left, top, width, height }: View): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 1.5}" height="${height * 1.5}" viewBox="${left} ${top} ${width} ${height}"><defs>${defs}${SOFT}</defs>${body}</svg>`;
}

export function samplePhotoSvg({ id, shape }: SamplePhoto): string {
  const draw = DRAWINGS[Number(id.slice(-4))];
  if (!draw) throw new Error(`Nobody has drawn sample photo ${id}`);
  return drawnSvg(draw(), VIEWS[shape]);
}

export function sceneSvg(name: string): string | null {
  const draw = SCENES.get(name);
  if (!draw) return null;
  const { width, height, defs, body } = draw();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMax slice"><defs>${defs}${SOFT}</defs>${body}</svg>`;
}
