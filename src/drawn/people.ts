type Hair = "crop" | "fade" | "side" | "long" | "bun" | "curls" | "bald" | "hat" | "scarf" | "bob";
type Clothes = "suit" | "dress" | "open" | "plain";

export type Person = {
  skin: number;
  hair: Hair;
  hairTone: number;
  clothes: Clothes;
  cloth: number;
  wide: number;
  tall: number;
  smile: number;
  hasGlasses: boolean;
  hasBeard: boolean;
};

export type Stance = { x: number; y: number; height: number; turn: number };

export const HER: Person = { skin: 200, hair: "bob", hairTone: 24, clothes: "dress", cloth: 244, wide: 1, tall: 1.02, smile: 0.9, hasGlasses: false, hasBeard: false };

const OTHER_HAIR: [Hair, ...Hair[]] = ["crop", "fade", "side", "long", "bun", "curls", "bald", "hat", "scarf", "long", "crop", "curls"];
const CLOTHES: [Clothes, ...Clothes[]] = ["suit", "dress", "plain", "open"];
const BEARDED: Hair[] = ["crop", "fade", "side", "bald", "curls"];
const LIGHTEST_CLOTH = 168;

export function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function someone(seed: number): Person {
  const random = randomFrom(seed);
  const pick = <T,>(from: [T, ...T[]]): T => from[Math.floor(random() * from.length)] ?? from[0];
  const hair = pick(OTHER_HAIR);
  const clothes = pick(CLOTHES);
  return {
    skin: 96 + random() * 118,
    hair,
    hairTone: 16 + random() ** 2 * 170,
    clothes: hair === "scarf" ? "plain" : clothes,
    cloth: 24 + random() * (LIGHTEST_CLOTH - 24),
    wide: 0.92 + random() * 0.16,
    tall: 0.94 + random() * 0.14,
    smile: random(),
    hasGlasses: random() > 0.84,
    hasBeard: random() > 0.6 && BEARDED.includes(hair),
  };
}

export function inShade(person: Person, light: number): Person {
  return { ...person, skin: person.skin * light, hairTone: person.hairTone * light, cloth: person.cloth * light };
}

const TONE_STEP = 12;
type Surface = "cloth" | "skin" | "hair";

export function grey(tone: number): string {
  const level = Math.round(Math.min(255, Math.max(0, tone))).toString(16).padStart(2, "0");
  return `#${level}${level}${level}`;
}

const steps = Array.from({ length: Math.floor(255 / TONE_STEP) + 1 }, (_, step) => step * TONE_STEP);
const stop = (offset: number, tone: number) => `<stop offset="${offset}" stop-color="${grey(tone)}"/>`;

const GRADIENTS: Record<string, string> = Object.fromEntries(
  steps.flatMap((tone) => [
    [idOf("cloth", tone), `<linearGradient id="${idOf("cloth", tone)}" x2="1" y2=".4">${stop(0, tone + 26)}${stop(1, tone - 34)}</linearGradient>`],
    [idOf("skin", tone), `<radialGradient id="${idOf("skin", tone)}" cx=".3" cy=".25" r=".85">${stop(0, tone + 34)}${stop(0.55, tone)}${stop(1, tone - 66)}</radialGradient>`],
    [idOf("hair", tone), `<linearGradient id="${idOf("hair", tone)}" x2="1" y2="1">${stop(0, tone + 48)}${stop(0.6, tone)}</linearGradient>`],
  ]),
);

function idOf(surface: Surface, tone: number): string {
  return `${surface}${Math.round(Math.min(252, Math.max(0, tone)) / TONE_STEP)}`;
}

function lit(surface: Surface, tone: number): string {
  return `url(#${idOf(surface, tone)})`;
}

export function fading(id: string, from: number, to: number): string {
  return `<linearGradient id="${id}" x2=".8" y2="1">${stop(0, from)}${stop(1, to)}</linearGradient>`;
}

const GRAIN = `<filter id="grain" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="3" result="noise"/><feColorMatrix in="noise" values="0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 1"/><feComposite in2="SourceGraphic" operator="arithmetic" k2=".55" k3="1" k4="-.275"/><feComposite in2="SourceGraphic" operator="in"/></filter>`;

export function picture({ width, height }: { width: number; height: number }, content: string): string {
  const used = new Set([...content.matchAll(/url\(#(\w+)\)/g)].map(([, id = ""]) => id));
  const gradients = Object.entries(GRADIENTS).filter(([id]) => used.has(id)).map(([, gradient]) => gradient);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><defs>${GRAIN}${gradients.join("")}</defs><g filter="url(#grain)">${content}</g></svg>`;
}

const inTenths = (value: number) => String(Math.round(value * 10) / 10);

function pen(across: number, down: number) {
  return (path: string) => {
    let isAcross = true;
    return path.replace(/-?\d*\.?\d+/g, (share) => {
      const size = isAcross ? across : down;
      isAcross = !isAcross;
      return inTenths(Number(share) * size);
    });
  };
}

const CAP: Partial<Record<Hair, { low: number; puff: number }>> = {
  crop: { low: -0.08, puff: 1.03 },
  fade: { low: -0.3, puff: 0.98 },
  side: { low: 0.1, puff: 1.08 },
  long: { low: 0.5, puff: 1.16 },
  bun: { low: 0, puff: 1.04 },
};

const BEARD = "M-.98 .05C-.95 .85-.45 1.14 0 1.14C.45 1.14 .95 .85 .98 .05C.9 .42 .8 .62 .62 .62C.48 .62 .42 .4 .2 .38Q0 .43-.2 .38C-.42 .4-.48 .62-.62 .62C-.8 .62-.9 .42-.98 .05z";

export function drawPerson(person: Person, { x, y, height, turn }: Stance): string {
  const unit = height / 10;
  const half = { width: 1.5 * unit * person.wide, height: 2 * unit * person.tall };
  const body = pen(unit, unit);
  const head = pen(half.width, half.height);
  const look = turn * 0.2;
  const aside = (share: number) => share + look;
  const skin = lit("skin", person.skin);
  const hair = lit("hair", person.hairTone);
  const cloth = lit("cloth", person.cloth);
  const ellipse = (at: { x: number; y: number; rx: number; ry: number }, paint: string) =>
    `<ellipse cx="${inTenths(at.x * half.width)}" cy="${inTenths(at.y * half.height)}" rx="${inTenths(at.rx * half.width)}" ry="${inTenths(at.ry * half.height)}" ${paint}/>`;
  const line = (path: string, tone: number, thickness: number, opacity = 1) =>
    `<path d="${path}" fill="none" stroke="${grey(tone)}" stroke-width="${inTenths(thickness * unit)}" stroke-linecap="round"${opacity < 1 ? ` opacity="${opacity}"` : ""}/>`;
  const shape = (path: string, fill: string) => `<path d="${path}" fill="${fill}"/>`;

  const behind: string[] = [];
  if (person.hair === "long") behind.push(ellipse({ x: 0, y: 0.45, rx: 1.32, ry: 1.42 }, `fill="${hair}"`));

  const torso = [shape(body("M-.7 2.1C-1.6 2.8-3.7 2.7-4.1 5L-4.8 30L4.8 30L4.1 5C3.7 2.7 1.6 2.8 .7 2.1z"), cloth)];
  torso.push(shape(body("M-.72 1L-.8 2.7Q0 3.7 .8 2.7L.72 1z"), grey(person.skin - 38)));
  if (person.clothes === "suit") {
    torso.push(shape(body("M-.95 2.45L0 6.4L.95 2.45Q0 3.5-.95 2.45z"), grey(person.cloth + 120)));
    torso.push(shape(body("M-.28 3.1L.28 3.1L.34 6L0 6.5L-.34 6z"), grey(28)));
  }
  if (person.clothes === "dress") torso.push(shape(body("M-1.5 2.62Q0 5.6 1.5 2.62Q0 2.9-1.5 2.62z"), grey(person.skin - 14)));
  if (person.clothes === "open") torso.push(shape(body("M-1.5 2.62Q0 4.4 1.5 2.62Q0 2.9-1.5 2.62z"), grey(person.skin - 14)));

  const face = [ellipse({ x: -1, y: 0.15, rx: 0.13, ry: 0.21 }, `fill="${skin}"`), ellipse({ x: 1, y: 0.15, rx: 0.13, ry: 0.21 }, `fill="${skin}"`)];
  face.push(shape(head("M-1-.2C-1-1.1 1-1.1 1-.2C1 .55 .5 1 0 1C-.5 1-1 .55-1-.2z"), skin));
  if (person.hasBeard) face.push(`<path d="${head(BEARD)}" fill="${grey(person.hairTone * 0.6 + person.skin * 0.2)}" opacity=".85"/>`);
  for (const side of [-1, 1]) {
    face.push(ellipse({ x: aside(side * 0.41), y: 0, rx: 0.09, ry: 0.078 }, `fill="${grey(14)}"`));
    face.push(line(head(`M${aside(side * 0.22)}-.2Q${aside(side * 0.45)}-.28 ${aside(side * 0.66)}-.18`), person.hairTone * 0.7, 0.13, 0.8));
  }
  face.push(line(head(`M${aside(0.04)} .06Q${aside(0.24)} .3 ${aside(-0.04)} .31`), 0, 0.12, 0.3));
  if (person.smile > 0.55) face.push(shape(head(`M${aside(-0.38)} .5Q${aside(0)} .6 ${aside(0.38)} .5Q${aside(0)} ${0.62 + person.smile * 0.18} ${aside(-0.38)} .5z`), grey(Math.max(226, person.skin))));
  else face.push(line(head(`M${aside(-0.26)} .56Q${aside(0)} ${0.58 + person.smile * 0.16} ${aside(0.26)} .56`), 30, 0.14, 0.75));
  if (person.hasGlasses) {
    for (const side of [-1, 1]) face.push(ellipse({ x: aside(side * 0.44), y: 0, rx: 0.35, ry: 0.18 }, `fill="none" stroke="${grey(16)}" stroke-width="${inTenths(0.15 * unit)}"`));
    face.push(line(head(`M${aside(-0.09)}-.02L${aside(0.09)}-.02`), 16, 0.15));
  }

  return `<g transform="translate(${inTenths(x)} ${inTenths(y)}) rotate(${inTenths(turn * 5)})">${behind.join("")}${torso.join("")}${face.join("")}${drawHair(person, half, unit)}</g>`;
}

function drawHair({ hair, hairTone, cloth }: Person, half: { width: number; height: number }, unit: number): string {
  const head = pen(half.width, half.height);
  const fill = `fill="${lit("hair", hairTone)}"`;
  const circle = (x: number, y: number, radius: number) => `<circle cx="${inTenths(x)}" cy="${inTenths(y)}" r="${inTenths(radius)}"/>`;
  const cap = CAP[hair];
  if (cap) {
    const { low, puff } = cap;
    const top = `<path d="${head(`M${-puff} ${low}C${-1.22 * puff}-1.5 ${1.22 * puff}-1.5 ${puff} ${low}C.92-.42 .5-.62 .1-.56C-.4-.5-.86-.4 ${-puff} ${low}z`)}"/>`;
    return `<g ${fill}>${hair === "bun" ? circle(0, -1.28 * half.height, 0.62 * unit) : ""}${top}</g>`;
  }
  if (hair === "bob") return `<path ${fill} d="${head("M-1.3 .72C-1.5-1.62 1.5-1.62 1.3 .72Q1.05 .86 .84 .66C1.02 .1 .96-.3 .86-.4L-.86-.4C-.96-.3-1.02 .1-.84 .66Q-1.05 .86-1.3 .72z")}"/>`;
  if (hair === "curls") {
    const curls = Array.from({ length: 11 }, (_, i) => {
      const angle = Math.PI * (0.97 + (i / 10) * 1.06);
      return circle(Math.cos(angle) * half.width * 1.08, -0.3 * half.height + Math.sin(angle) * half.height * 0.78, 0.66 * unit);
    });
    return `<g ${fill}>${curls.join("")}<path d="${head("M-1-.35C-1-1.2 1-1.2 1-.35C.6-.62-.6-.62-1-.35z")}"/></g>`;
  }
  const wool = `fill="${lit("cloth", Math.max(24, cloth - 16))}"`;
  if (hair === "hat") return `<g ${wool}><ellipse cy="${inTenths(-0.58 * half.height)}" rx="${inTenths(1.7 * half.width)}" ry="${inTenths(0.2 * half.height)}"/><path d="${head("M-.95-.6C-.9-1.45 .9-1.45 .95-.6z")}"/></g>`;
  if (hair === "scarf") return `<path ${wool} fill-rule="evenodd" d="${head("M0-1.2C1.3-1.2 1.45 0 1.3 .8C1.5 1.3 1.2 1.7 0 1.75C-1.2 1.7-1.5 1.3-1.3 .8C-1.45 0-1.3-1.2 0-1.2zM0-.68C-.7-.68-.86-.2-.82 .15C-.75 .65-.4 .94 0 .94C.4 .94 .75 .65 .82 .15C.86-.2 .7-.68 0-.68z")}"/>`;
  return "";
}
