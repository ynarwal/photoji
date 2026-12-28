// Times a guest's fast face search on this computer: `node scripts/face-search-bench.ts [photos] [faces per photo]`. A phone is several times slower.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { type AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const PHOTOS_PER_PAGE = 1000;
const FACE_NUMBERS = 128;
const EVENT_ID = 1;
const RUNS = 5;
const MATCH_SCORE = 0.36;

const [photoCount = 2000, facesPerPhoto = 3] = process.argv.slice(2).map(Number);

async function loadRecords(): Promise<typeof import("../src/features/faces/client/_face-records")> {
  const entry = new URL("../src/features/faces/client/_face-records.ts", import.meta.url).pathname;
  const { outputFiles } = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm", logLevel: "error" });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0]?.contents ?? "").toString("base64")}`);
}

function randomFace(): Float32Array {
  const face = Float32Array.from({ length: FACE_NUMBERS }, () => Math.random() + Math.random() + Math.random() - 1.5);
  const length = Math.hypot(...face);
  return face.map((n) => n / length);
}

const median = (times: number[]) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)] ?? 0;
const inMs = (ms: number) => `${ms.toFixed(0)} ms`;
const inMb = (bytes: number) => `${(bytes / 1e6).toFixed(2)} MB`;

const { scoreRecords, sealRecord, parseEventFaces } = await loadRecords();
const cipher = await crypto.subtle.importKey("raw", crypto.getRandomValues(new Uint8Array(32)), "AES-GCM", false, ["encrypt", "decrypt"]);
const selfie = randomFace();
const photos = await Promise.all(
  Array.from({ length: photoCount }, async (_, i) => {
    const id = randomUUID();
    const isOfTheGuest = i % 50 === 0;
    const faces = Array.from({ length: facesPerPhoto }, (_, j) => (isOfTheGuest && j === 0 ? selfie : randomFace()));
    return [id, await sealRecord(cipher, EVENT_ID, id, faces)];
  }),
);

const pages = Array.from({ length: Math.ceil(photoCount / PHOTOS_PER_PAGE) }, (_, i) => {
  const isLast = (i + 1) * PHOTOS_PER_PAGE >= photoCount;
  return JSON.stringify({ photos: photos.slice(i * PHOTOS_PER_PAGE, (i + 1) * PHOTOS_PER_PAGE), next: isLast ? null : String(i + 1) });
});
const zipped = pages.map((page) => gzipSync(page));

const server = createServer((request, response) => {
  const page = zipped[Number(request.url?.slice(1))];
  response.writeHead(page ? 200 : 404, { "content-type": "application/json", "content-encoding": "gzip" }).end(page);
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address() as AddressInfo;

const fetching: number[] = [];
const matching: number[] = [];
let found = 0;
for (let run = 0; run < RUNS; run++) {
  const started = performance.now();
  const listed = [];
  for (let next: string | null = "0"; next !== null; ) {
    const page = parseEventFaces(await (await fetch(`http://127.0.0.1:${port}/${next}`)).json());
    if (!page) throw new Error("The page of records can't be read.");
    listed.push(...page.photos);
    next = page.next;
  }
  const fetched = performance.now();
  const scores = await scoreRecords(cipher, EVENT_ID, listed, [selfie]);
  if (scores.size !== photoCount) throw new Error(`Only ${scores.size} of ${photoCount} records opened.`);
  found = [...scores.values()].filter((score) => score >= MATCH_SCORE).length;
  fetching.push(fetched - started);
  matching.push(performance.now() - fetched);
}
server.close();

const size = (parts: { length: number }[]) => parts.reduce((sum, part) => sum + part.length, 0);
console.log(`${photoCount} photos with ${facesPerPhoto} faces each, median of ${RUNS} runs on this computer`);
console.log(`download  ${inMb(size(zipped))} gzipped (${inMb(size(pages))} of JSON) in ${pages.length} requests`);
console.log(`fetch     ${inMs(median(fetching))} from this computer, so no network time`);
console.log(`decrypt and match  ${inMs(median(matching))}, ${found} photos found`);
