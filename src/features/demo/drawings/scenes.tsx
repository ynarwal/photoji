import { AMBER, CREAM, PINK, bouquet, box, circle, ellipse, glow, leaf, line, repeat, rose, shade, shadowOnGround, shape, type Drawing } from "./brush";

type Scene = Drawing & { width: number; height: number };

function signOnATable(): Scene {
  const garland = line("M-10 70Q160 150 320 74T610 64", "#5f8a66", 5) + repeat(26, (i) => leaf(-10 + i * 24, 90 + Math.sin(i / 2.6) * 26, 44, i % 2 ? 60 : 116, i % 3 ? "#7ea57c" : "#5f8a66")) + rose(120, 116, 22, PINK) + rose(300, 84, 24, AMBER) + rose(470, 74, 20, CREAM);
  const table = box(0, 600, 600, 160, "url(#wood)") + box(0, 600, 600, 8, "#c08a6a") + line("M0 668h600M0 720h600", "#5d3724", 3, 'opacity="0.4"');
  const vase = shadowOnGround(104, 650, 86, 14) + bouquet(98, 520, 0.86, -4) + shape("M56 512h86q-12 26 -2 60q8 46 -6 78h-70q-14 -32 -6 -78q10 -34 -2 -60Z", "url(#vase)");
  const candle = shadowOnGround(520, 662, 60, 11) + circle(520, 520, 90, "url(#flame)") + box(492, 560, 56, 102, "#fffaf0", 7) + ellipse(520, 562, 28, 7, "#f3e2c4") + line("M520 560v-14", "#4a3a2a", 4) + shape("M520 550q-15 -18 0 -46q15 28 0 46Z", "#ffb43c") + shape("M520 548q-7 -10 0 -24q7 14 0 24Z", "#fff2c0");
  return {
    width: 600, height: 760,
    defs: shade("wall", "down", [0, "#dfe7dc"], [1, "#b9ccbb"]) + shade("wood", "down", [0, "#a9714f"], [1, "#7c4c34"]) + glow("flame", "#ffd58a") + shade("vase", "across", [0, "#cfe3e6"], [0.5, "#f2fafa"], [1, "#a9c9ce"]),
    body: box(0, 0, 600, 760, "url(#wall)") + shape("M0 0H420L120 560H0Z", "#fff", 'opacity="0.22"') + garland + table + vase + candle,
  };
}

export const SCENES = new Map<string, () => Scene>([["table", signOnATable]]);
