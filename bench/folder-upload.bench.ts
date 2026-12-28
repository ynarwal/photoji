// How long a photographer's folder takes, and what the browser spends on it. Run one case in Docker:
//   node scripts/e2e-in-docker.ts --config=playwright.bench.config.ts -g "2,000 photos of 10 MB"
// The tables are in the log the script names. Runs on two branches compare as long as they share this folder.
import { execFileSync } from "node:child_process";
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { hostEvent } from "../e2e/host-event";
import { BASE_URL, runSql } from "../e2e/worker";
import { makePhotoFolder } from "./photo-folder";
import { startStandIn, type Photos, type StandIn } from "./stand-in";

const MB = 1024 * 1024;
const LAPTOP = { width: 1280, height: 800 };
const SAMPLE_EVERY_MS = 500;
const STEPS = 10;
const PIXEL = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==", "base64");

type Marks = { uploadedAt: number[]; prepareMs: number[]; droppedAt: number };
type Sample = { at: number; uploaded: number; busyMs: number; scriptMs: number; layoutMs: number; heapMb: number; memoryMb: number; storedMb: number; nodes: number };

function watchUploads(): void {
  const marks: Marks = { uploadedAt: [], prepareMs: [], droppedAt: 0 };
  Object.assign(window, { marks });
  document.addEventListener("photo-uploaded", () => marks.uploadedAt.push(performance.now()));
  document.addEventListener("drop", () => (marks.droppedAt = performance.now()), true);
  const startedAt = new WeakMap<Worker, Map<number, number>>();
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (this: Worker, message: { id: number }) {
    if (!startedAt.has(this)) {
      startedAt.set(this, new Map());
      this.addEventListener("message", (event: MessageEvent<{ id: number }>) => {
        const since = startedAt.get(this)!.get(event.data.id);
        if (since !== undefined) marks.prepareMs.push(performance.now() - since);
      });
    }
    startedAt.get(this)!.set(message.id, performance.now());
    return post.call(this, message);
  } as typeof post;
}

const marksOf = (page: Page) => page.evaluate(() => (window as unknown as { marks: Marks }).marks);

function browserMemoryMb(): number {
  const rows = execFileSync("ps", ["-eo", "rss,args"], { encoding: "utf8" }).split("\n");
  const kb = rows.filter((row) => /chrome/.test(row)).reduce((sum, row) => sum + Number(row.trim().split(/\s+/)[0]), 0);
  return Math.round(kb / 1024);
}

async function takeSample(page: Page, cdp: CDPSession): Promise<Sample> {
  const { metrics } = await cdp.send("Performance.getMetrics");
  const metric = (name: string) => metrics.find((one) => one.name === name)!.value;
  const [at, uploaded, stored] = await page.evaluate(async () => [performance.now(), (window as unknown as { marks: Marks }).marks.uploadedAt.length, (await navigator.storage.estimate()).usage ?? 0] as const);
  const layoutMs = (metric("LayoutDuration") + metric("RecalcStyleDuration")) * 1000;
  return { at, uploaded, busyMs: metric("TaskDuration") * 1000, scriptMs: metric("ScriptDuration") * 1000, layoutMs, heapMb: metric("JSHeapUsedSize") / MB, memoryMb: browserMemoryMb(), storedMb: stored / MB, nodes: metric("Nodes") };
}

async function dropFolder(page: Page, cdp: CDPSession, folder: string): Promise<void> {
  for (const type of ["dragEnter", "dragOver", "drop"] as const) {
    await cdp.send("Input.dispatchDragEvent", { type, x: 600, y: 500, data: { items: [], files: [folder], dragOperationsMask: 1 } });
  }
}

const mean = (values: number[]) => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length);

function report(title: string, marks: Marks, samples: Sample[], standIn: StandIn): void {
  const count = marks.uploadedAt.length;
  const size = Math.max(1, Math.floor(count / STEPS));
  const rows = [];
  for (let from = 0; from + size <= count; from += size) {
    const start = from === 0 ? marks.droppedAt : marks.uploadedAt[from - 1]!;
    const end = marks.uploadedAt[from + size - 1]!;
    const before = samples.findLast((sample) => sample.at <= start) ?? samples[0]!;
    const after = samples.find((sample) => sample.at >= end) ?? samples.at(-1)!;
    const span = Math.max(1, after.at - before.at);
    const share = (key: "busyMs" | "scriptMs" | "layoutMs") => `${Math.round(((after[key] - before[key]) / span) * 100)}%`;
    rows.push({
      photos: `${from + 1}-${from + size}`,
      "photos/s": Number(((size * 1000) / (end - start)).toFixed(2)),
      "main busy": share("busyMs"), script: share("scriptMs"), layout: share("layoutMs"),
      "resize ms": Math.round(mean(marks.prepareMs.slice(from, from + size))),
      "server ms": Math.round(mean(standIn.uploadMs.slice(from, from + size))),
      "heap MB": Math.round(after.heapMb), "browser MB": after.memoryMb, "stored MB": Math.round(after.storedMb), nodes: after.nodes,
    });
  }
  const seconds = (marks.uploadedAt.at(-1)! - marks.droppedAt) / 1000;
  console.log(`\n${title}: ${count} photos in ${seconds.toFixed(1)} s, ${(count / seconds).toFixed(2)} photos/s`);
  console.log(`most stored ${Math.round(Math.max(...samples.map((s) => s.storedMb)))} MB, most memory ${Math.max(...samples.map((s) => s.memoryMb))} MB, sent ${Math.round(standIn.receivedBytes() / MB)} MB`);
  console.table(rows);
}

type Case = { count: number; bytes: number; photos: Photos; already?: number };

async function uploadFolder(title: string, { count, bytes, photos, already = 0 }: Case): Promise<void> {
  const info = test.info();
  const browser = info.project.use.channel === "chromium" ? await (await import("@playwright/test")).chromium.launch({ channel: "chromium" }) : null;
  if (!browser) throw new Error("The bench needs full Chromium.");
  const { host, path, id } = await hostEvent(browser, { name: "Bench", photos: 1, viewport: LAPTOP, settings: "just_me = 1, event_date = date('now', '+5 days')" });
  const [row] = JSON.parse(runSql(`SELECT id FROM photos WHERE event_id = ${id}`)) as { results: { id: string }[] }[];
  const photoId = row!.results[0]!.id;
  const fragment = await host.context().request.get(`${BASE_URL}${path}?fragment=1&ids=${photoId}`);
  const html = (await fragment.text()).match(/<figure[\s\S]*?<\/figure>/)![0];
  if (already > 0) {
    runSql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${already})
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'bench-${id}-' || n.i, ${id}, 'Cleo', 'image/jpeg', ${Date.now()} - n.i FROM n`);
  }
  const standIn = await startStandIn(new URL(BASE_URL), photos, { id: photoId, html, thumb: PIXEL });
  const folder = info.outputPath("wedding");
  const jpegBytes = await makePhotoFolder(host, folder, { count, bytes });
  console.log(`\n${title}: each file is ${(bytes / MB).toFixed(1)} MB, ${(jpegBytes / MB).toFixed(1)} MB of it picture`);

  await host.addInitScript(watchUploads);
  await host.goto(`${standIn.url}${path}`);
  const cdp = await host.context().newCDPSession(host);
  await cdp.send("Performance.enable");
  const samples = [await takeSample(host, cdp)];
  await dropFolder(host, cdp, folder);
  await expect(host.locator("#status")).toContainText(/Uploading|uploaded/, { timeout: 120_000 });
  const queuedAt = await host.evaluate(() => performance.now());
  console.log(`queued in ${((queuedAt - (await marksOf(host)).droppedAt) / 1000).toFixed(1)} s`);
  for (let last = samples[0]!; last.uploaded < count; ) {
    await host.waitForTimeout(SAMPLE_EVERY_MS);
    last = await takeSample(host, cdp);
    samples.push(last);
    if (samples.length % 60 === 0) console.log(`${(last.at / 1000).toFixed(0)} s: ${last.uploaded} uploaded, ${Math.round(last.storedMb)} MB stored`);
  }
  report(title, await marksOf(host), samples, standIn);
  standIn.close();
  await browser.close();
}

const CASES: Record<string, Case> = {
  "try: 60 photos of 10 MB, network left out": { count: 60, bytes: 10 * MB, photos: "swallowed" },
  "2,000 photos of 10 MB, network left out": { count: 2000, bytes: 10 * MB, photos: "swallowed" },
  "2,000 photos of 200 KB, network left out": { count: 2000, bytes: 200 * 1024, photos: "swallowed" },
  "2,000 photos of 200 KB, stored by the local server": { count: 2000, bytes: 200 * 1024, photos: "stored by the real server" },
  "200 photos of 200 KB into an event with 2,000, stored by the local server": { count: 200, bytes: 200 * 1024, photos: "stored by the real server", already: 2000 },
  "2,000 photos of 10 MB, all uploaded already": { count: 2000, bytes: 10 * MB, photos: "all known already" },
};

for (const [title, one] of Object.entries(CASES)) test(title, () => uploadFolder(title, one));
