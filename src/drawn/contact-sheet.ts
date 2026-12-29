import { HER, drawPerson, fading, grey, picture, randomFrom, someone } from "./people";

export const FRAME = { width: 120, height: 80 };
export const SHEET = { columns: 8, rows: 5 };
export const FRAMES = SHEET.columns * SHEET.rows;
export const HERS = [2, 7, 11, 16, 19, 25, 28, 34, 37];

const FIRST_EVENING_FRAME = 22;
const CAST_SEED = 640;
const CAST_SIZE = 16;
const CAST_HEIGHT = 100;

type Spot = { x: number; y: number; height: number };
const row = (count: number, spot: Spot, gap: number): Spot[] => Array.from({ length: count }, (_, i) => ({ ...spot, x: spot.x + i * gap }));

const SHOTS = {
  portrait: { her: 0, spots: [{ x: 62, y: 38, height: 92 }] },
  pair: { her: 1, spots: [{ x: 38, y: 36, height: 74 }, { x: 80, y: 40, height: 74 }] },
  trio: { her: 0, spots: [{ x: 26, y: 42, height: 66 }, { x: 61, y: 35, height: 66 }, { x: 96, y: 43, height: 66 }] },
  group: { her: 4, spots: [...row(4, { x: 18, y: 26, height: 44 }, 28), ...row(3, { x: 34, y: 50, height: 52 }, 29)] },
  far: { her: 2, spots: row(6, { x: 16, y: 50, height: 30 }, 17.5) },
  lights: { her: 0, spots: [] },
} satisfies Record<string, { her: number; spots: Spot[] }>;
type Shot = keyof typeof SHOTS;

const ROLL: Shot[] = [
  "far", "pair", "trio", "portrait", "pair", "group", "trio", "pair",
  "portrait", "trio", "pair", "group", "far", "pair", "portrait", "trio",
  "portrait", "pair", "group", "trio", "pair", "portrait", "lights", "trio",
  "pair", "pair", "far", "group", "trio", "portrait", "pair", "lights",
  "trio", "group", "pair", "far", "portrait", "group", "pair", "lights",
];

function guest(id: string, spot: Spot, lean: number): string {
  return `<use href="#${id}" transform="translate(${spot.x} ${spot.y}) scale(${spot.height / CAST_HEIGHT}) rotate(${Math.round(lean * 8)})"/>`;
}

function drawFrame(shot: Shot, index: number): string {
  const random = randomFrom(index * 13 + 5);
  const isEvening = index >= FIRST_EVENING_FRAME;
  const lights = Array.from({ length: isEvening ? 11 : 5 }, () => {
    const at = { x: Math.round(random() * FRAME.width), y: Math.round(random() * FRAME.height * 0.55), r: Math.round(20 + random() * 60) / 10 };
    return `<circle cx="${at.x}" cy="${at.y}" r="${at.r}" opacity="${(0.12 + random() * 0.3).toFixed(2)}"/>`;
  });
  const { her, spots } = SHOTS[shot];
  const isHers = HERS.includes(index);
  const firstGuest = Math.floor(random() * CAST_SIZE);
  const people = spots.map((spot, i) => guest(isHers && i === her ? "her" : `guest${(firstGuest + i * 3) % CAST_SIZE}`, spot, random() - 0.5));
  const x = (index % SHEET.columns) * FRAME.width;
  const y = Math.floor(index / SHEET.columns) * FRAME.height;
  return `<svg x="${x}" y="${y}" width="${FRAME.width}" height="${FRAME.height}"><path fill="url(#${isEvening ? "evening" : "day"})" d="M0 0h${FRAME.width}v${FRAME.height}H0z"/><g fill="${grey(255)}">${lights.join("")}</g>${people.join("")}</svg>`;
}

const LIGHT = fading("day", 207, 142) + fading("evening", 90, 22);

export function contactSheetSvg(): string {
  const standing = { x: 0, y: 0, height: CAST_HEIGHT };
  const cast = Array.from({ length: CAST_SIZE }, (_, i) => `<g id="guest${i}">${drawPerson(someone(CAST_SEED + i), { ...standing, turn: i % 2 === 0 ? 0.5 : -0.5 })}</g>`);
  const defs = `<defs>${LIGHT}<g id="her">${drawPerson(HER, { ...standing, turn: 0 })}</g>${cast.join("")}</defs>`;
  return picture({ width: SHEET.columns * FRAME.width, height: SHEET.rows * FRAME.height }, defs + ROLL.map(drawFrame).join(""));
}
