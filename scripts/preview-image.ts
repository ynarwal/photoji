import { readFileSync } from "node:fs";
import { build } from "esbuild";

async function bundled<Module>(file: string): Promise<Module> {
  const entry = new URL(`../src/${file}`, import.meta.url).pathname;
  const { outputFiles } = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm", logLevel: "error" });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0]?.contents ?? "").toString("base64")}`);
}

const { CROWD, HER_PLACE, crowdSvg } = await bundled<typeof import("../src/drawn/crowd")>("drawn/crowd.ts");
const { LOOP_CSS, aroundFace, loopMark } = await bundled<typeof import("../src/drawn/loop")>("drawn/loop.ts");
const { WORDMARK_CSS, wordmark } = await bundled<typeof import("../src/core/wordmark")>("core/wordmark.ts");
const inline = (type: string, content: string | Buffer) => `data:${type};base64,${Buffer.from(content).toString("base64")}`;
const font = readFileSync(new URL("../public/fonts/bricolage-grotesque-700.woff2", import.meta.url).pathname);
const crowdWithoutGrain = crowdSvg().replace(' filter="url(#grain)"', "");

process.stdout.write(`<!DOCTYPE html>
<meta charset="utf-8">
<style>
@font-face { font-family: Head; src: url(${inline("font/woff2", font)}); }
body { --font-head: Head; --yellow: #ffc81a; --mark: #141310; margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #ffc81a; color: #141310; }
.wordmark { position: absolute; left: 56px; top: 40px; font-size: 32px; }
h1 { position: absolute; left: 48px; top: 96px; margin: 0; font: 700 194px/1 Head; letter-spacing: -0.04em; white-space: nowrap; }
.crowd { position: absolute; inset: 330px 0 0; }
.crowd img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 0; }
${WORDMARK_CSS}${LOOP_CSS}
</style>
${wordmark()}
<h1>There you are.</h1>
<div class="crowd"><img src="${inline("image/svg+xml", crowdWithoutGrain)}">${loopMark({ on: CROWD, around: aroundFace(HER_PLACE), thickness: 9 })}</div>
`);
