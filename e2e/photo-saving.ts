import { expect, type Download, type Page } from "./test";
import { joinAs } from "./join";
import { closeHomeScreenOffer, createEvent, expectAllAdded, fingerprints, savedFile, takeShots, type Shot } from "./photo-journey";
import { catchShares, lastShared, type Refusal, shareCount } from "./share-sheet";
import { type TestServer } from "./worker";

// Saving photos to the phone when something goes wrong on the way.

export const SAVING_TIMEOUT_MS = 90_000;
const ORIGINALS = /\/photos\/[^/]+\/original$/;

async function addPhotos(page: Page, server: TestServer, count: number, refusals: Refusal[] = []): Promise<Shot[]> {
  await catchShares(page, refusals);
  await closeHomeScreenOffer(page);
  const shots = await takeShots(page, count);
  await page.goto(createEvent(server));
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(shots);
  await expectAllAdded(page, count);
  return shots;
}

async function openFirstPhoto(page: Page): Promise<void> {
  await page.locator("#grid button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
}

async function save(page: Page, button: "#share-photo" | "#download", shot: Shot): Promise<void> {
  const downloading = page.waitForEvent("download");
  await page.locator(button).click();
  const download: Download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.jpg$/);
  expect(fingerprints([await savedFile(download)])).toEqual(fingerprints([shot.buffer]));
  expect(await shareCount(page)).toBe(0);
  await expect(page.locator("#viewer")).toBeVisible();
}

// An iPhone has one button, so when its share sheet can't have the photo, the button saves the file.
async function expectSavedInstead(page: Page, shot: Shot): Promise<void> {
  await expect(page.locator("#download")).toBeHidden();
  await save(page, "#share-photo", shot);
  await expect(page.locator("#share-photo")).not.toHaveAttribute("aria-busy", "true");
}

// Anywhere else Download is beside Share, so Share says what went wrong and Download still saves.
async function expectDownloadBesideShare(page: Page, shot: Shot): Promise<void> {
  await page.locator("#share-photo").click();
  await expect(page.locator("#toast-message")).toHaveText("Couldn’t share the photo. Check your signal and try again, or download it.");
  await expect(page.locator("#share-photo")).not.toHaveAttribute("aria-busy", "true");
  await page.unroute(ORIGINALS);
  await save(page, "#download", shot);
}

const requestFails = (page: Page) => page.route(ORIGINALS, (route) => route.abort());
const serverFails = (page: Page) => page.route(ORIGINALS, (route) => route.fulfill({ status: 500, body: "Something went wrong" }));

async function failThen(page: Page, server: TestServer, fail: (page: Page) => Promise<unknown>, check: (page: Page, shot: Shot) => Promise<void>): Promise<void> {
  const [shot] = await addPhotos(page, server, 1);
  await fail(page);
  await openFirstPhoto(page);
  await check(page, shot!);
}

export const saveWhenTheRequestFails = (page: Page, server: TestServer) => failThen(page, server, requestFails, expectSavedInstead);
export const saveWhenTheServerFails = (page: Page, server: TestServer) => failThen(page, server, serverFails, expectSavedInstead);
export const downloadWhenTheRequestFails = (page: Page, server: TestServer) => failThen(page, server, requestFails, expectDownloadBesideShare);
export const downloadWhenTheServerFails = (page: Page, server: TestServer) => failThen(page, server, serverFails, expectDownloadBesideShare);

// Half the photo arrives and then the connection drops, which no route can do, so the page's own fetch does it.
async function cutPhotosOff(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await realFetch(input, init);
      const url = input instanceof Request ? input.url : String(input);
      if (!/\/photos\/[^/]+\/original$/.test(url)) return response;
      const bytes = new Uint8Array(await response.arrayBuffer());
      const half = bytes.slice(0, bytes.length / 2);
      let isHalfSent = false;
      const body = new ReadableStream({
        pull(controller) {
          if (isHalfSent) return controller.error(new TypeError("network error"));
          isHalfSent = true;
          controller.enqueue(half);
        },
      });
      return new Response(body, { status: response.status, headers: response.headers });
    };
  });
}

export async function saveWhenThePhotoIsCutOff(page: Page, server: TestServer): Promise<void> {
  await cutPhotosOff(page);
  await failThen(page, server, async () => {}, expectSavedInstead);
}

export async function downloadWhenThePhotoIsCutOff(page: Page, server: TestServer): Promise<void> {
  await cutPhotosOff(page);
  await failThen(page, server, async () => {}, expectDownloadBesideShare);
}

async function tapWhileTheSheetIsRefused(page: Page): Promise<void> {
  await page.locator("#share-photo").click();
  await expect(page.locator("#toast-message")).toHaveText(/^The photo is ready\. Tap again to (save or )?share it\.$/);
  expect(await shareCount(page)).toBe(0);
}

// The first refusal means the tap got old while the photo loaded. A second one means the sheet won't open at all.
export async function saveWhenTheSheetIsRefused(page: Page, server: TestServer): Promise<void> {
  const [shot] = await addPhotos(page, server, 1, ["NotAllowedError", "NotAllowedError"]);
  await openFirstPhoto(page);
  await tapWhileTheSheetIsRefused(page);
  await expectSavedInstead(page, shot!);
}

export async function shareOnTheSecondTap(page: Page, server: TestServer): Promise<void> {
  const [shot] = await addPhotos(page, server, 1, ["NotAllowedError"]);
  await openFirstPhoto(page);
  await tapWhileTheSheetIsRefused(page);
  await page.route(ORIGINALS, (route) => route.abort());
  await page.locator("#share-photo").click();
  await expect.poll(() => shareCount(page)).toBe(1);
  expect(fingerprints(await lastShared(page))).toEqual(fingerprints([shot!.buffer]));
}

export async function closeTheSheetThenSave(page: Page, server: TestServer): Promise<void> {
  const [shot] = await addPhotos(page, server, 1, ["AbortError"]);
  const downloads: Download[] = [];
  page.on("download", (download) => downloads.push(download));
  await openFirstPhoto(page);
  const button = page.locator("#share-photo");
  const fetched = page.waitForResponse(ORIGINALS);
  await button.click();
  await fetched;
  await expect(button).not.toHaveAttribute("aria-busy", "true");
  expect(await shareCount(page)).toBe(0);

  await button.click();
  await expect.poll(() => shareCount(page)).toBe(1);
  expect(fingerprints(await lastShared(page))).toEqual(fingerprints([shot!.buffer]));
  expect(downloads).toHaveLength(0);
}
