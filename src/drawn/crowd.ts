import { HER, drawPerson, grey, inShade, picture, randomFrom, someone, type Person, type Stance } from "./people";

const SEED = 12;
const HER_ROW = { y: 196, height: 166, light: 0.86 };
const ROWS = [
  { y: 58, height: 124, light: 0.7 },
  HER_ROW,
  { y: 372, height: 212, light: 1 },
  { y: 584, height: 262, light: 1 },
];
const HER_SEAT = 10;
const SEAT_SHARE = 0.72;

export const CROWD = { width: 2000, height: 640 };

export const HER_PLACE = { x: HER_SEAT * HER_ROW.height * SEAT_SHARE, y: HER_ROW.y, height: HER_ROW.height };

type Spot = { seat: number; stance: Stance; person: Person };

function standingIn(row: number, { y, height, light }: typeof HER_ROW): Spot[] {
  const step = height * SEAT_SHARE;
  const seats = Math.ceil(CROWD.width / step) + 2;
  const random = randomFrom(SEED + row);
  return Array.from({ length: seats }, (_, i) => {
    const seat = i - 1;
    const isHer = ROWS[row] === HER_ROW && seat === HER_SEAT;
    if (isHer) return { seat, stance: { ...HER_PLACE, turn: 0 }, person: HER };
    const x = seat * step + (row % 2 === 0 ? step / 2 : 0) + (random() - 0.5) * step * 0.2;
    const stance = { x, y: y + (random() - 0.5) * height * 0.12, height, turn: (random() - 0.5) * 2 };
    return { seat, stance, person: inShade(someone(SEED * 1000 + row * 101 + seat), light) };
  });
}

const STANDING = ROWS.map((place, row) => standingIn(row, place));

export function placeOf(row: number, seat: number): Stance {
  const spot = STANDING[row]?.find((spot) => spot.seat === seat);
  if (!spot) throw new Error(`Nobody stands in row ${row}, seat ${seat} of the crowd.`);
  return spot.stance;
}

function drawRow({ y, height }: typeof HER_ROW, row: number): string {
  const people = (STANDING[row] ?? []).map(({ person, stance }) => drawPerson(person, stance));
  const isBackRow = row === 0;
  const shadow = isBackRow ? "" : `<path fill="${grey(28)}" d="M0 ${Math.round(y + height * 0.62)}h${CROWD.width}v${CROWD.height}H0z"/>`;
  return shadow + people.join("");
}

export function crowdSvg(): string {
  return picture(CROWD, ROWS.map(drawRow).join(""));
}
