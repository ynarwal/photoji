import { execFileSync } from "node:child_process";
import { chromium, expect, test, type BrowserContext, type CDPSession, type Page } from "@playwright/test";
import { ANA, BEN, drawFace } from "../e2e/drawn-faces";
import { hostEvent } from "../e2e/host-event";
import { BASE_URL, runSql } from "../e2e/worker";
import { cameraPhoto, makePhotoFolder } from "./photo-folder";
import { startStandIn, type Photos, type StandIn } from "./stand-in";

const MB = 1024 * 1024;
const LAPTOP = { width: 1280, height: 800 };
const SAMPLE_EVERY_MS = 500;
const STEPS = 10;
const PIXEL = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==", "base64");

type Marks = { uploadedAt: number[]; prepareMs: number[]; faceMs: number[]; droppedAt: number };
type Sample = { at: number; uploaded: number; busyMs: number; scriptMs: number; layoutMs: number; heapMb: number; memoryMb: number; storedMb: number; nodes: number };

function watchUploads(): void {
  const marks: Marks = { uploadedAt: [], prepareMs: [], faceMs: [], droppedAt: 0 };
  Object.assign(window, { marks });
  document.addEventListener("photo-uploaded", () => marks.uploadedAt.push(performance.now()));
  for (const added of ["drop", "change"]) document.addEventListener(added, () => (marks.droppedAt ||= performance.now()), true);
  const startedAt = new WeakMap<Worker, Map<number, number>>();
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (this: Worker, message: { id: number; job?: string }) {
    if (!startedAt.has(this)) {
      startedAt.set(this, new Map());
      this.addEventListener("message", (event: MessageEvent<{ id: number; job?: string }>) => {
        const since = startedAt.get(this)!.get(event.data.id);
        if (since === undefined) return;
        if (event.data.job === undefined) marks.prepareMs.push(performance.now() - since);
        if (event.data.job === "find") marks.faceMs.push(performance.now() - since);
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

async function pickFolder(page: Page, folder: string): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a folder" }).click();
  await (await chooser).setFiles(folder);
}

async function addAgain(page: Page, folder: string, count: number): Promise<void> {
  await page.reload();
  const startedAt = Date.now();
  await dropFolder(page, await page.context().newCDPSession(page), folder);
  await expect(page.locator("#status")).toHaveText(`All ${count} uploaded`, { timeout: 30 * 60_000 });
  console.log(`the same folder added again: done in ${((Date.now() - startedAt) / 1000).toFixed(1)} s`);
}

async function closeAndReopen(page: Page, uploaded: number): Promise<void> {
  const address = page.url();
  const stored = await page.evaluate(async () => (await navigator.storage.estimate()).usage ?? 0);
  await page.close();
  const later = await page.context().newPage();
  await later.route("**/photos", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await later.goto(address);
  await later.waitForTimeout(5000);
  const restored = await later.locator("#grid .uploading").count();
  const offered = await later.locator("#carry-on:not([hidden])").allTextContents();
  console.log(`closed with ${uploaded} uploaded and ${Math.round(stored / MB)} MB stored. Opened again: ${restored} photos carry on by themselves, offer: ${offered.join(" ").trim() || "none"}`);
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

async function ownProfile(folder: string, cookies: Parameters<BrowserContext["addCookies"]>[0]): Promise<BrowserContext> {
  const profile = await chromium.launchPersistentContext(folder, { channel: "chromium", viewport: LAPTOP });
  await profile.addCookies(cookies);
  return profile;
}

type Case = { count: number; bytes: number; photos: Photos; already?: number; megabitsPerSecond?: number; closeAfterMs?: number; isPicked?: boolean; isAddedAgain?: boolean; isFindingFaces?: boolean };

async function uploadFolder(title: string, { count, bytes, photos, already = 0, megabitsPerSecond, closeAfterMs = Infinity, isPicked = false, isAddedAgain = false, isFindingFaces }: Case): Promise<void> {
  const info = test.info();
  const browser = await chromium.launch({ channel: "chromium" });
  const { host: guestWindow, path, id } = await hostEvent(browser, { name: "Bench", photos: 1, viewport: LAPTOP, settings: `just_me = 1, event_date = date('now', '+5 days'), faces_enabled = ${isFindingFaces ? 1 : 0}` });
  const shot = { size: 480, background: "#506070", shiftX: 0 };
  const faces = isFindingFaces === undefined ? [] : [await drawFace(browser, ANA, shot), await drawFace(browser, BEN, shot), await drawFace(browser, ANA, shot)];
  const profile = await ownProfile(info.outputPath("profile"), await guestWindow.context().cookies());
  await browser.close();
  const host = await profile.newPage();
  const [row] = JSON.parse(runSql(`SELECT id FROM photos WHERE event_id = ${id}`)) as { results: { id: string }[] }[];
  const photoId = row!.results[0]!.id;
  const fragment = await host.context().request.get(`${BASE_URL}${path}?fragment=1&ids=${photoId}`);
  const html = (await fragment.text()).match(/<figure[\s\S]*?<\/figure>/)![0];
  if (isFindingFaces) runSql(`DELETE FROM photos WHERE id = '${photoId}'`);
  if (already > 0) {
    runSql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${already})
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT 'bench-${id}-' || n.i, ${id}, 'Cleo', 'image/jpeg', ${Date.now()} - n.i FROM n`);
  }
  const standIn = await startStandIn(new URL(BASE_URL), photos, { id: photoId, html, thumb: PIXEL, display: await cameraPhoto(host, [1600, 1067], faces) }, megabitsPerSecond);
  const folder = info.outputPath("wedding");
  const jpegBytes = await makePhotoFolder(host, folder, { count, bytes, faces });
  console.log(`\n${title}: each file is ${(bytes / MB).toFixed(1)} MB, ${(jpegBytes / MB).toFixed(1)} MB of it picture`);

  await host.addInitScript(watchUploads);
  if (isPicked) await host.addInitScript(() => Reflect.deleteProperty(window, "showDirectoryPicker"));
  await host.goto(`${standIn.url}${path}`);
  const cdp = await host.context().newCDPSession(host);
  await cdp.send("Performance.enable");
  const samples = [await takeSample(host, cdp)];
  if (isPicked) await pickFolder(host, folder);
  else await dropFolder(host, cdp, folder);
  await expect(host.locator("#status")).toContainText(/Uploading|uploaded/, { timeout: 120_000 });
  const queuedAt = await host.evaluate(() => performance.now());
  console.log(`queued in ${((queuedAt - (await marksOf(host)).droppedAt) / 1000).toFixed(1)} s`);
  const closeAt = queuedAt + closeAfterMs;
  for (let last = samples[0]!; last.uploaded < count && last.at < closeAt; ) {
    await host.waitForTimeout(SAMPLE_EVERY_MS);
    last = await takeSample(host, cdp);
    samples.push(last);
    if (samples.length % 60 === 0) console.log(`${(last.at / 1000).toFixed(0)} s: ${last.uploaded} uploaded, ${Math.round(last.storedMb)} MB stored`);
  }
  report(title, await marksOf(host), samples, standIn);
  if (isFindingFaces) await reportFaces(host, standIn);
  if (isAddedAgain) await addAgain(host, folder, count);
  if (Number.isFinite(closeAfterMs)) await closeAndReopen(host, samples.at(-1)!.uploaded);
  standIn.close();
  await profile.close();
}

async function reportFaces(page: Page, standIn: StandIn): Promise<void> {
  const uploadsDoneAt = Date.now();
  const strip = page.locator("#photo-prep");
  await expect.poll(async () => (await strip.isHidden()) || (await strip.innerText()).includes("stopped"), { timeout: 60 * 60_000 }).toBe(true);
  await expect(strip).toBeHidden();
  const { faceMs } = await marksOf(page);
  console.log(`looked for faces in ${faceMs.length} photos, ${Math.round(mean(faceMs))} ms each, ${((Date.now() - uploadsDoneAt) / 1000).toFixed(1)} s after the last upload, with ${standIn.displaysSent()} copies downloaded again`);
}

const CASES: Record<string, Case> = {
  "try: 60 photos of 10 MB, network left out": { count: 60, bytes: 10 * MB, photos: "swallowed" },
  "2,000 photos of 10 MB with faces, network left out, face search off": { count: 2000, bytes: 10 * MB, photos: "swallowed", isFindingFaces: false },
  "2,000 photos of 10 MB with faces, network left out, face search on": { count: 2000, bytes: 10 * MB, photos: "swallowed", isFindingFaces: true },
  "150 photos of 10 MB with faces on 100 Mbps, face search off": { count: 150, bytes: 10 * MB, photos: "swallowed", megabitsPerSecond: 100, isFindingFaces: false },
  "150 photos of 10 MB with faces on 100 Mbps, face search on": { count: 150, bytes: 10 * MB, photos: "swallowed", megabitsPerSecond: 100, isFindingFaces: true },
  "2,000 photos of 10 MB, network left out": { count: 2000, bytes: 10 * MB, photos: "swallowed" },
  "2,000 photos of 200 KB, network left out": { count: 2000, bytes: 200 * 1024, photos: "swallowed" },
  "2,000 photos of 200 KB, stored by the local server, then added again": { count: 2000, bytes: 200 * 1024, photos: "stored by the real server", isAddedAgain: true },
  "200 photos of 200 KB into an event with 2,000, stored by the local server": { count: 200, bytes: 200 * 1024, photos: "stored by the real server", already: 2000 },
  "2,000 photos of 10 MB on 100 Mbps, closed after 30 seconds": { count: 2000, bytes: 10 * MB, photos: "swallowed", megabitsPerSecond: 100, closeAfterMs: 30_000 },
  "2,000 photos of 10 MB on 100 Mbps, picked as in Safari and closed after 30 seconds": { count: 2000, bytes: 10 * MB, photos: "swallowed", megabitsPerSecond: 100, closeAfterMs: 30_000, isPicked: true },
  "2,000 photos of 10 MB, all uploaded already": { count: 2000, bytes: 10 * MB, photos: "all known already" },
};

for (const [title, one] of Object.entries(CASES)) test(title, () => uploadFolder(title, one));
