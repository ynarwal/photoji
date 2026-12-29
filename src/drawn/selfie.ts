import { HER, drawPerson, fading, picture } from "./people";

export const SELFIE = { width: 300, height: 560 };
export const SELFIE_FACE = { x: 150, y: 218, height: 330 };

export function selfieSvg(): string {
  const wall = `${fading("wall", 128, 34)}<path fill="url(#wall)" d="M0 0h${SELFIE.width}v${SELFIE.height}H0z"/>`;
  return picture(SELFIE, wall + drawPerson(HER, { ...SELFIE_FACE, turn: 0 }));
}
