import { addPhotos, closeHomeScreenOffer, createEvent, expectAllAdded, fingerprints, takeShots, JOURNEY_TIMEOUT_MS } from "./photo-journey";
import { catchShares, lastShared, shareCount } from "./share-sheet";
import { devices, expect, test } from "./test";
import { SAFARI_SERVER } from "./worker";

test.use({ ...devices["iPhone 15"], baseURL: SAFARI_SERVER.url, ignoreHTTPSErrors: true });
test.setTimeout(JOURNEY_TIMEOUT_MS);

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
