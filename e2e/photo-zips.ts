import { createHash, randomBytes } from "node:crypto";
import { expect, type Browser, type Page } from "./test";
import { addPhotos, closeHomeScreenOffer, createEvent, fingerprints, savedFile } from "./photo-journey";
import { runSql, type TestServer } from "./worker";
import { zipFiles } from "./zip-files";

// Every way to get a zip besides a guest's "Download all", on any phone or computer. Each e2e/*-zips.spec.ts runs these steps on its own device.

export const ZIP_TIMEOUT_MS = 90_000;
const HOUR_MS = 3600_000;

async function saveZip(page: Page, startDownload: () => Promise<unknown>): Promise<Buffer[]> {
  const downloading = page.waitForEvent("download");
  await startDownload();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  return zipFiles(await savedFile(download));
}

export async function downloadSelected(page: Page, server: TestServer): Promise<void> {
  const path = createEvent(server);
  await closeHomeScreenOffer(page);
  await addPhotos(page, path);
  await page.reload();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  const photos = page.locator("#grid button.open");
  const chosen: Buffer[] = [];
  for (const position of [0, 2]) {
    const photo = photos.nth(position);
    await photo.click();
    const id = await photo.getAttribute("data-id");
    chosen.push(await (await page.request.get(`${path}/photos/${id}/original`)).body());
  }

  const asksHow = await page.evaluate(() => "showDirectoryPicker" in window);
  const zipped = await saveZip(page, async () => {
    await page.getByRole("button", { name: "Download 2" }).click();
    if (asksHow) await page.getByRole("link", { name: "Download a zip" }).click();
  });
  expect(fingerprints(zipped)).toEqual(fingerprints(chosen));
}

async function openAsHost(browser: Browser, server: TestServer): Promise<Page> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'phones@example.com', ${Date.now() + HOUR_MS})`, server.index);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: server.url }]);
  return context.newPage();
}

export async function downloadAsHost(browser: Browser, page: Page, server: TestServer): Promise<void> {
  const path = createEvent(server);
  const event = `share_token = '${path.split("/").pop()}'`;
  const emailedToken = randomBytes(16).toString("hex");
  runSql(`UPDATE events SET plan = 'guests_25', download_token = '${emailedToken}' WHERE ${event}`, server.index);
  await closeHomeScreenOffer(page);
  const photos = fingerprints((await addPhotos(page, path)).map((shot) => shot.buffer));

  const host = await openAsHost(browser, server);
  await host.goto(path);
  await host.locator("#download-all").click();
  const everything = await saveZip(host, () => host.locator("#download-start").click());
  expect(everything).toHaveLength(photos.length);
  expect(fingerprints(everything)).toEqual(photos);

  // Opening the emailed link starts a download instead of a page, which Playwright reports as a failed visit.
  const emailed = await saveZip(host, () => host.goto(`/download/${emailedToken}.zip`).catch(() => null));
  expect(fingerprints(emailed)).toEqual(photos);
}
