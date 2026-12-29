import { randomBytes } from "node:crypto";
import { type Browser, type BrowserContext, devices, expect, type Page, type Request, test } from "./test";
import { standInFaceWorker } from "./face-stand-in";
import { hostEvent, type HostEvent } from "./host-event";
import { catchShares, lastShared, type Refusal, shareCount } from "./share-sheet";
import { distinct, runSql } from "./worker";
import { zipFiles } from "./zip-files";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const PHOTO_URL = /\/photos\/[0-9a-f-]+\/(thumb|display|original)$/;

type Uploaded = { id: string; bytes: Buffer };
type Photographed = HostEvent & { photos: Uploaded[] };

async function upload(host: Page, count: number): Promise<Uploaded[]> {
  const known = await host.locator("#grid button.open").evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute("data-id")));
  const uploaded: Uploaded[] = [];
  for (let n = 0; n < count; n++) {
    const bytes = distinct(PNG);
    await host.locator("#pick").setInputFiles({ name: `${n}.png`, mimeType: "image/png", buffer: bytes });
    await expect(host.locator("#grid figure:not(.uploading) button.open")).toHaveCount(known.length + n + 1);
    const id = await host.locator("#grid button.open").first().getAttribute("data-id");
    uploaded.push({ id: id!, bytes });
  }
  return uploaded;
}

async function photographed(browser: Browser, count: number): Promise<Photographed> {
  const event = await hostEvent(browser, { name: `Lina and Omar ${RUN}`, settings: "just_me = 1, faces_enabled = 1" });
  await event.host.goto(event.path);
  return { ...event, photos: await upload(event.host, count) };
}

function watchRequests(context: BrowserContext): Request[] {
  const requests: Request[] = [];
  context.on("request", (request) => requests.push(request));
  return requests;
}

const begin = (page: Page) => page.locator("#found-start").getByRole("button", { name: "Take a selfie" });

async function takeFirstSelfie(page: Page): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await begin(page).click();
  await (await chooser).setFiles({ name: "selfie.png", mimeType: "image/png", buffer: PNG });
}

async function expectNoListOfMatches(requests: Request[], ids: string[]): Promise<void> {
  const naming = requests.filter((request) => {
    const sent = `${request.url()} ${request.postData() ?? ""}`;
    return ids.filter((id) => sent.includes(id)).length > 0 && !PHOTO_URL.test(new URL(request.url()).pathname);
  });
  expect(naming.map((request) => `${request.method()} ${request.url()}`)).toEqual([]);
  const posts = requests.filter((request) => request.method() !== "GET").map((request) => `${new URL(request.url()).pathname.split("/").at(-1)} ${request.postData()}`);
  expect(posts).toEqual(['faces {"optin":true}']);
}

test("a guest's first visit leads with a selfie, lands on their own photos, and never tells us which ones matched", async ({ browser, page, context }) => {
  const { path, photos } = await photographed(browser, 4);
  const mine = [photos[0]!, photos[2]!];
  await standInFaceWorker(context, mine.map(({ id }) => id));
  const requests = watchRequests(context);
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Find your photos" })).toBeVisible();
  await expect(begin(page)).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator("#grid")).toBeHidden();
  await expect(page.locator("#found-tab")).toHaveAttribute("aria-pressed", "true");
  expect(requests.filter((request) => /face-worker|\/faces\//.test(request.url()))).toEqual([]);

  await takeFirstSelfie(page);
  await expect(page.locator("#selfie-sheet")).toBeHidden();
  await expect(page.locator("#found-title")).toHaveText("You’re in 2 photos");
  await expect(page.locator("#found-title")).toBeFocused();
  await expect(page.locator("#found-announce")).toHaveText("You’re in 2 photos");
  await expect(page.locator("#found-progress")).toHaveText("Checked 4 of 4");
  await expect(page.locator("#found-grid button.open")).toHaveCount(2);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download all 2" }).click();
  const zip = await download;
  expect(zip.suggestedFilename()).toBe(`lina-and-omar-${RUN}.zip`);
  const stream = await zip.createReadStream();
  const files = zipFiles(Buffer.concat(await stream.toArray()));
  expect(files).toHaveLength(2);
  for (const { bytes } of mine) expect(files.some((file) => file.equals(bytes))).toBe(true);
  await expect(page.getByRole("button", { name: "Download all 2" })).toBeEnabled();
  await expectNoListOfMatches(requests, photos.map(({ id }) => id));
});

test("a guest whose camera doesn't open is told what else they can do, and the gallery stays open to them", async ({ browser, page, context }) => {
  const { path, photos } = await photographed(browser, 2);
  await standInFaceWorker(context, [photos[0]!.id]);
  await page.goto(path);
  const chooser = page.waitForEvent("filechooser");
  await begin(page).click();
  await chooser;
  await page.locator("#selfie-input").dispatchEvent("cancel");
  await expect(page.locator("#selfie-status")).toHaveText("No selfie yet. If the camera won’t open, a picture of you works too.");
  await page.locator("#selfie-sheet").getByRole("button", { name: "Browse the gallery" }).click();
  await expect(page.locator("#selfie-sheet")).toBeHidden();
  await expect(page.locator("#grid button.open")).toHaveCount(2);
  await expect(page.locator("#found")).toBeHidden();
  await expect(page.locator('#tabs .tab[data-album=""]')).toBeFocused();

  await page.reload();
  await expect(page.locator("#grid button.open").first()).toBeVisible();
  await expect(page.locator('#tabs .tab[data-album=""]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#found-tab")).toHaveAttribute("aria-pressed", "false");
});

test("a picture from the phone works in place of the camera", async ({ browser, page, context }) => {
  const { path, photos } = await photographed(browser, 1);
  await standInFaceWorker(context, [photos[0]!.id]);
  await page.goto(path);
  const camera = page.waitForEvent("filechooser");
  await begin(page).click();
  await camera;
  const pictures = page.waitForEvent("filechooser");
  await page.locator("#selfie-choose").dispatchEvent("click");
  await (await pictures).setFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("#found-title")).toHaveText("You’re in 1 photo");
  await expect(page.getByRole("button", { name: "Download the photo" })).toBeVisible();
});

test("the selfie button shows whole on the smallest phone, with a booking strip on the page and no bar over it", async ({ browser, page }) => {
  const { id, path } = await photographed(browser, 1);
  runSql(`UPDATE events SET booking_name = 'Vera Lind Photography', booking_shown = 1 WHERE id = ${id}`);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(path);
  await expect(page.locator("#book-open")).toBeVisible();
  await expect(page.locator("#bar")).toBeHidden();
  const button = await begin(page).boundingBox();
  expect(button!.y).toBeGreaterThanOrEqual(0);
  expect(button!.y + button!.height).toBeLessThanOrEqual(568);
});

test("a browser that can't look for faces gets the gallery, with nothing about selfies", async ({ browser, page }) => {
  const { path } = await photographed(browser, 1);
  await page.addInitScript(() => Reflect.deleteProperty(window, "OffscreenCanvas"));
  await page.goto(path);
  await expect(page.locator("#grid button.open")).toBeVisible();
  await expect(page.locator("#found-tab")).toBeHidden();
  await expect(page.locator('#tabs .tab[data-album=""]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Take a selfie" })).toBeHidden();
});

test("the QR code's link, with the event's key at its end, opens on the guest's photos too", async ({ browser, page }) => {
  const { path } = await photographed(browser, 1);
  await page.goto(`${path}#k=${"k".repeat(43)}`);
  await expect(page.getByRole("heading", { name: "Find your photos" })).toBeVisible();
  expect(page.url()).not.toContain("k=");
});

test("a check that missed a photo never says there are none of the guest", async ({ browser, page, context }) => {
  const { path, photos } = await photographed(browser, 2);
  await standInFaceWorker(context, [photos[0]!.id]);
  await context.route(new RegExp(`/photos/${photos[0]!.id}/thumb$`), (route) => (route.request().resourceType() === "fetch" ? route.abort() : route.fallback()));
  await page.goto(path);
  await takeFirstSelfie(page);
  await expect(page.locator("#found-progress")).toContainText("Couldn’t check 1 photo.");
  await expect(page.locator("#found-title")).toHaveText("Not every photo is checked yet");
  await expect(page.locator("#found-announce")).toHaveText(/^Not every photo is checked yet\. Couldn’t check 1 photo\./);
  await expect(page.locator("#found-none")).toBeHidden();
});

test.describe(() => {
  test.use({ expectedBrowserErrors: /The face check stopped/ });

  test("a check that stops says how to carry on, and carries on from there", async ({ browser, page, context }) => {
    const { path, photos } = await photographed(browser, 1);
    await standInFaceWorker(context, [photos[0]!.id]);
    await page.goto(path);
    let isOffline = true;
    await context.route(/\?fragment=1/, (route) => (isOffline ? route.abort() : route.fallback()));
    await takeFirstSelfie(page);
    await expect(page.locator("#found-progress")).toHaveText("The search stopped. Check your signal, then tap Photos I’m in to carry on.");
    await expect(page.locator("#found-title")).toHaveText("Not every photo is checked yet");
    isOffline = false;
    await page.locator("#found-tab").click();
    await expect(page.locator("#found-title")).toHaveText("You’re in 1 photo");
  });
});

test("a link to one photo still opens that photo", async ({ browser, page }) => {
  const { path, photos } = await photographed(browser, 2);
  await page.goto(`${path}#photo-${photos[0]!.id}`);
  await expect(page.locator("#viewer")).toBeVisible();
});

test("a guest in none of the photos is told what to try, and one tap opens the gallery", async ({ browser, page, context }) => {
  const { path } = await photographed(browser, 2);
  await standInFaceWorker(context, []);
  await page.goto(path);
  await takeFirstSelfie(page);
  await expect(page.locator("#found-title")).toHaveText("No photos of you yet");
  const none = page.locator("#found-none");
  await expect(none).toContainText("Try another selfie in good light");
  await expect(none).toContainText("come back later");
  await expect(page.locator("#found-download")).toBeHidden();
  await expect(none.getByRole("button", { name: "Try another selfie" })).toBeVisible();
  await none.getByRole("button", { name: "Browse the gallery" }).click();
  await expect(page.locator("#grid button.open").first()).toBeVisible();
  await page.locator("#found-tab").click();
  await expect(none).toBeVisible();
});

test("a returning guest lands on their photos and is told about new ones of them", async ({ browser, page, context }) => {
  const { host, path, photos } = await photographed(browser, 2);
  await standInFaceWorker(context, [photos[0]!.id]);
  await page.goto(path);
  await takeFirstSelfie(page);
  await expect(page.locator("#found-title")).toHaveText("You’re in 1 photo");
  await expect(page.locator("#found-new")).toBeHidden();

  const added = await upload(host, 2);
  await context.unrouteAll();
  await standInFaceWorker(context, [photos[0]!.id, added[0]!.id]);
  await page.goto("about:blank");
  await page.goto(path);
  await expect(page.locator("#found-title")).toHaveText("You’re in 2 photos");
  await expect(page.locator("#found-start")).toBeHidden();
  await expect(page.locator("#found-new")).toHaveText("1 new photo of you since last time");

  await page.reload();
  await expect(page.locator("#found-progress")).toHaveText("Checked 4 of 4");
  await expect(page.locator("#found-title")).toHaveText("You’re in 2 photos");
  await expect(page.locator("#found-new")).toBeHidden();
});

async function findAllOn(page: Page, { path, photos }: Photographed, refusals: Refusal[] = []): Promise<void> {
  await standInFaceWorker(page.context(), photos.map(({ id }) => id));
  await catchShares(page, refusals);
  await page.goto(path);
  await takeFirstSelfie(page);
  await expect(page.locator("#found-progress")).toHaveText(`Checked ${photos.length} of ${photos.length}`);
}

test("on Android, Share waits for another tap when the photos took too long, and closing the sheet keeps them ready", async ({ browser, page, context }) => {
  const event = await photographed(browser, 2);
  const requests = watchRequests(context);
  await findAllOn(page, event, ["NotAllowedError", "AbortError"]);
  await expect(page.locator("#found-keep button:visible")).toHaveText(["Download all 2", "Share all 2"]);
  await page.locator("#found-share").click();
  await expect(page.locator("#found-share")).toHaveText("Ready. Share 2");
  await page.locator("#found-share").click();
  await expect(page.locator("#found-share")).toBeEnabled();
  await expect(page.locator("#found-share")).toHaveText("Ready. Share 2");
  await page.locator("#found-share").click();
  await expect.poll(() => shareCount(page)).toBe(1);
  expect(await lastShared(page)).toHaveLength(2);
  await expect(page.locator("#toast")).toBeHidden();
  await expectNoListOfMatches(requests, event.photos.map(({ id }) => id));
});

test.describe(() => {
  test.use({ expectedBrowserErrors: /The found photos couldn't be shared/ });

  test("a share the phone keeps refusing says to download instead", async ({ browser, page }) => {
    await findAllOn(page, await photographed(browser, 1), ["NotAllowedError", "NotAllowedError"]);
    await page.locator("#found-share").click();
    await expect(page.locator("#found-share")).toHaveText("Ready. Share the photo");
    await page.locator("#found-share").click();
    await expect(page.locator("#toast")).toContainText("Couldn’t share the photos. Try again, or download them instead.");
    await expect(page.locator("#found-share")).toHaveText("Share the photo");
  });
});

test("on an iPhone the main button hands the full-size photos to the share sheet, ten at a time", async ({ browser }) => {
  const event = await photographed(browser, 12);
  const { userAgent, viewport, hasTouch } = devices["iPhone 15"];
  const context = await browser.newContext({ userAgent, viewport, hasTouch });
  const page = await context.newPage();
  await findAllOn(page, event);
  await expect(page.locator("#found-keep button:visible")).toHaveText(["Save or share 10 of 12", "Download a zip"]);
  await expect(page.locator("#found-keep-hint")).toContainText("Save Images");
  await page.locator("#found-share").click();
  await expect.poll(() => shareCount(page)).toBe(1);
  const newestTen = event.photos.slice(2);
  const shared = await lastShared(page);
  expect(shared).toHaveLength(10);
  for (const { bytes } of newestTen) expect(shared.some((file) => file.equals(bytes))).toBe(true);
  await expect(page.locator("#found-share")).toHaveText("Save or share the last 2");
  await page.locator("#found-share").click();
  await expect.poll(() => shareCount(page)).toBe(2);
  expect(await lastShared(page)).toHaveLength(2);
  await expect(page.locator("#found-share")).toHaveText("Save or share 10 of 12");
  await context.close();
});

test("a photo whose full size hasn't arrived is saved as its smaller copy, and one that has gone is left out", async ({ browser, page, context }) => {
  const event = await photographed(browser, 3);
  const [arriving, gone] = event.photos;
  await context.route(new RegExp(`/photos/${arriving!.id}/original`), (route) => route.fulfill({ status: 409 }));
  await context.route(new RegExp(`/photos/${gone!.id}/(display|original)`), (route) => route.fulfill({ status: 404 }));
  await findAllOn(page, event);
  const words = "1 photo was left out, because the event no longer has it.";
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download all 3" }).click();
  const stream = await (await download).createReadStream();
  expect(zipFiles(Buffer.concat(await stream.toArray()))).toHaveLength(2);
  await expect(page.locator("#toast")).toContainText(`1 photo is a smaller copy, because its full size hasn’t arrived yet. ${words}`);

  await page.locator("#found-share").click();
  await expect.poll(() => shareCount(page)).toBe(1);
  expect(await lastShared(page)).toHaveLength(2);
  await expect(page.locator("#toast")).toContainText(words);
});

test("a guest can do it all from the keyboard", async ({ browser, page, context }) => {
  const { path, photos } = await photographed(browser, 1);
  await standInFaceWorker(context, [photos[0]!.id]);
  await page.goto(path);
  await page.locator("#skip-link").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Find your photos" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(begin(page)).toBeFocused();
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles({ name: "selfie.png", mimeType: "image/png", buffer: PNG });
  await expect(page.locator("#found-title")).toBeFocused();
  await expect(page.locator("#found-progress")).toHaveText("Checked 1 of 1");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Download the photo" })).toBeFocused();

  await page.getByRole("button", { name: "Turn off" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Find your photos" })).toBeFocused();
});

test("an event with face search off still opens on the gallery", async ({ browser, page }) => {
  const { id, path } = await photographed(browser, 1);
  runSql(`UPDATE events SET faces_enabled = 0 WHERE id = ${id}`);
  await page.goto(path);
  await expect(page.locator("#grid button.open")).toBeVisible();
  await expect(page.getByRole("button", { name: "Take a selfie" })).toBeHidden();
});
