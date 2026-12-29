import { addPhotos, closeHomeScreenOffer, createEvent, expectAllAdded, fingerprints, takeShots, JOURNEY_TIMEOUT_MS } from "./photo-journey";
import { catchShares, lastShared, shareCount } from "./share-sheet";
import { devices, expect, type Page, test } from "./test";
import { runSql, SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(JOURNEY_TIMEOUT_MS);

// Photos with no file, only to be counted.
function addRows(path: string, count: number, from = 1): void {
  runSql(
    `WITH RECURSIVE n(i) AS (SELECT ${from} UNION ALL SELECT i + 1 FROM n WHERE i < ${from + count - 1}) INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT printf('%08x-0000-0000-0000-%012x', n.i, events.id), events.id, 'Cleo', 'image/jpeg', n.i FROM events, n WHERE share_token = '${path.slice("/e/".length)}'`,
    SAFARI_SERVER.index,
  );
}

const sheetButtons = (page: Page) => page.locator("#download-start, #save-turns").evaluateAll((all) => all.map((one) => ({ id: one.id, isFilled: !one.classList.contains("secondary") })));
const TURNS_FIRST = [{ id: "save-turns", isFilled: true }, { id: "download-start", isFilled: false }];
const ZIP_FIRST = [{ id: "download-start", isFilled: true }, { id: "save-turns", isFilled: false }];

test("past ten turns an iPhone offers the zip first, and still the turns for a few picked photos", async ({ page }) => {
  await catchShares(page);
  const path = createEvent(SAFARI_SERVER);
  addRows(path, 100);
  await page.goto(path);
  await page.locator("#download-all").click();
  await expect(page.getByRole("button", { name: "Save or share 10 of 100" })).toBeVisible();
  expect(await sheetButtons(page)).toEqual(TURNS_FIRST);
  await page.locator("#download-close").click();

  addRows(path, 1, 101);
  await page.reload();
  await page.locator("#download-all").click();
  await expect(page.getByRole("button", { name: "Save or share 10 of 101" })).toBeVisible();
  await expect(page.locator("#download-zip")).toHaveText(
    "A zip has all 101 in one go, in the Files app. Saving them to Photos takes 11 turns, 10 at a time. Choose Save Images in the sheet that opens.",
  );
  expect(await sheetButtons(page)).toEqual(ZIP_FIRST);
  await page.locator("#download-close").click();

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("#grid button.open").nth(0).click();
  await page.getByRole("button", { name: "Download 1" }).click();
  await expect(page.getByRole("button", { name: "Save or share the photo" })).toBeVisible();
  expect(await sheetButtons(page)).toEqual(TURNS_FIRST);
});

test("the zip that comes first opens outside an iPhone's Home Screen app too", async ({ page }) => {
  await catchShares(page);
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  const path = createEvent(SAFARI_SERVER);
  await addPhotos(page, path);
  addRows(path, 100);
  await page.reload();
  await page.locator("#download-all").click();
  await expect(page.getByRole("button", { name: "Save or share 10 of 103" })).toBeVisible();
  expect(await sheetButtons(page)).toEqual(ZIP_FIRST);
  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download a zip" }).click();
  expect(new URL((await downloading).url()).pathname).toMatch(/^\/download\/[0-9a-f]{32}\.zip$/);
});

test("an iPhone saves every photo in turns of ten, and picked photos on their own", async ({ page }) => {
  await catchShares(page);
  const path = createEvent(SAFARI_SERVER);
  await closeHomeScreenOffer(page);
  const shots = await addPhotos(page, path);
  const more = await takeShots(page, 9);
  await page.locator("#pick").setInputFiles(more);
  await expectAllAdded(page, 12);
  await page.reload();

  await page.locator("#download-all").click();
  await expect(page.locator("#download-zip")).toHaveText(
    "In the sheet that opens, choose Save Images to put them in Photos. All 12 take 2 turns, 10 at a time. A zip has them all in one go, in the Files app.",
  );
  await expect(page.getByRole("link", { name: "Download a zip" })).toBeVisible();
  await page.getByRole("button", { name: "Save or share 10 of 12" }).click();
  await expect.poll(() => shareCount(page)).toBe(1);
  const first = await lastShared(page);
  expect(first).toHaveLength(10);
  await page.getByRole("button", { name: "Save or share the last 2" }).click();
  await expect.poll(() => shareCount(page)).toBe(2);
  expect(fingerprints([...first, ...(await lastShared(page))])).toEqual(fingerprints([...shots, ...more].map((shot) => shot.buffer)));

  await page.locator("#download-close").click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("#grid button.open").nth(0).click();
  await page.getByRole("button", { name: "Download 1" }).click();
  await expect(page.locator("#download-title")).toHaveText("Download 1 photo");
  await page.getByRole("button", { name: "Save or share the photo" }).click();
  await expect.poll(() => shareCount(page)).toBe(3);
  expect(await lastShared(page)).toHaveLength(1);
});
