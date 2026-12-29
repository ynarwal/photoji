import { escapeHtml, safeHtml, type SafeHtml } from "../core/safe-html";

const SHAPES = [
  "M.63 .05C.3-.03 .03 .18 .04 .5C.05 .82 .3 .98 .55 .96C.84 .93 .98 .68 .96 .43C.94 .18 .74 .02 .44 .07C.36 .09 .3 .12 .25 .16",
  "M.3 .08C.62-.04 .97 .14 .97 .47C.97 .8 .74 .98 .46 .96C.16 .94 .01 .72 .04 .44C.07 .16 .36 .01 .68 .08C.74 .1 .79 .12 .83 .16",
  "M.08 .62C-.02 .3 .22 .03 .54 .04C.86 .05 1.02 .34 .95 .62C.88 .9 .58 1.02 .33 .92C.1 .82 0 .56 .09 .34C.11 .29 .14 .25 .17 .22",
];

type Size = { width: number; height: number };
export type Loop = { on: Size; around: Size & { x: number; y: number }; thickness: number; shape?: number };

export function loopMark({ on, around, thickness, shape = 0 }: Loop): SafeHtml {
  const start = { x: around.x - around.width / 2, y: around.y - around.height / 2 };
  let isAcross = true;
  const path = (SHAPES[shape % SHAPES.length] ?? "").replace(/-?\d*\.?\d+/g, (share) => {
    const at = isAcross ? start.x + Number(share) * around.width : start.y + Number(share) * around.height;
    isAcross = !isAcross;
    return `${Math.round(at * 10) / 10} `;
  });
  const view = escapeHtml(`0 0 ${on.width} ${on.height}`);
  return safeHtml`<svg class="loop" viewBox="${view}" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><path pathLength="1" stroke-width="${escapeHtml(String(thickness))}" d="${escapeHtml(path.trim())}"/></svg>`;
}

export function aroundFace({ x, y, height }: { x: number; y: number; height: number }): Loop["around"] {
  return { x, y: y + height * 0.01, width: height * 0.7, height: height * 0.76 };
}

export const LOOP_CSS = `
.loop { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.loop path { fill: none; stroke: var(--loop, var(--yellow)); stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1 2; }
`;
