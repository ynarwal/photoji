import { type Browser, type BrowserContext, expect, type Page, test } from "./test";
import { standInFaceWorker } from "./face-stand-in";
import { hostEvent } from "./host-event";
import { runSql } from "./worker";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function openEvent(browser: Browser, page: Page): Promise<string[]> {
  const { path } = await hostEvent(browser, { name: "Found moment", photos: 3, settings: "just_me = 1, faces_enabled = 1" });
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Find your photos" })).toBeVisible();
  return page.locator("#grid button.open").evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute("data-id")!));
}

async function holdFirstStep(context: BrowserContext): Promise<() => void> {
  let letGo = () => {};
  const isLetGo = new Promise<void>((resolve) => (letGo = resolve));
  await context.route(/\/e\/[0-9a-f]+\/faces$/, async (route) => {
    await isLetGo;
    await route.continue();
  });
  return letGo;
}

async function takeSelfie(page: Page): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#found-start").getByRole("button", { name: "Take a selfie" }).click();
  await (await chooser).setFiles({ name: "selfie.png", mimeType: "image/png", buffer: PNG });
}

test("the guest sees their own selfie with the loop round it while the phone gets ready, and then the loop is in the heading over their photos", async ({ browser, context, page }) => {
  const ids = await openEvent(browser, page);
  await standInFaceWorker(context, ids.slice(0, 2));
  const letGo = await holdFirstStep(context);
  const sent: string[] = [];
  context.on("request", (request) => request.method() !== "GET" && sent.push(`${new URL(request.url()).pathname.split("/").at(-1)} ${request.postData()}`));

  await takeSelfie(page);
  await expect(page.locator("#looking").getByText("Looking for you…")).toBeVisible();
  await expect(page.locator("#looking .loop")).toBeVisible();
  await expect(page.locator("#looking-selfie")).toHaveAttribute("src", /^blob:/);
  await expect(page.getByText("There you are.")).toBeHidden();

  letGo();
  await expect(page.locator("#selfie-sheet")).toBeHidden();
  await expect(page.getByText("There you are.")).toBeVisible();
  await expect(page.locator("#found-title")).toHaveText("You’re in 2 photos");
  await expect(page.locator("#found-here .loop")).toBeVisible();
  await expect(page.locator("figure .loop")).toHaveCount(0);
  await expect(page.locator("#looking-selfie")).not.toHaveAttribute("src");
  expect(sent).toEqual(['faces {"optin":true}']);
});

test("with less motion the loop is already drawn, and there is none when nobody is found", async ({ browser, context, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const ids = await openEvent(browser, page);
  await standInFaceWorker(context, ids.slice(0, 1));
  await takeSelfie(page);
  await expect(page.getByText("There you are.")).toBeVisible();
  await expect(page.locator("#found-here .loop path")).toHaveCSS("animation-name", "none");
  await expect(page.locator("#found-here .loop path")).toHaveCSS("stroke-dashoffset", "0px");

  const other = await context.newPage();
  const { path } = await hostEvent(browser, { name: "Nobody", photos: 2, settings: "just_me = 1, faces_enabled = 1" });
  await other.goto(path);
  await takeSelfie(other);
  await expect(other.locator("#found-title")).toHaveText("No photos of you yet");
  await expect(other.getByText("You may still be in some.")).toBeVisible();
  await expect(other.locator("#found-here")).toBeHidden();
  await expect(other.getByRole("button", { name: "Browse the gallery" })).toBeVisible();
});

async function findTwoWidePhotos(browser: Browser, page: Page): Promise<{ photos: string[]; bigger: string[] }> {
  const { id, path } = await hostEvent(browser, { name: "Wide photos", photos: 3, settings: "just_me = 1, faces_enabled = 1" });
  runSql(`UPDATE photos SET width = 1500, height = 1000 WHERE event_id = ${id}`);
  const bigger: string[] = [];
  await page.context().route(/\/photos\/[^/]+\/(thumb|display)$/, (route) => {
    const [, photo, copy] = /\/photos\/([^/]+)\/(\w+)$/.exec(route.request().url())!;
    if (copy === "display") bigger.push(photo!);
    return route.fulfill({ contentType: "image/png", body: PNG });
  });
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Find your photos" })).toBeVisible();
  const photos = await page.locator("#grid button.open").evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute("data-id")!));
  await standInFaceWorker(page.context(), photos.slice(0, 2));
  await takeSelfie(page);
  await expect(page.locator("#found-title")).toHaveText("You’re in 2 photos");
  await expect(page.locator("#found-progress")).toHaveText("Checked 3 of 3");
  return { photos, bigger };
}

test("the wide photo that comes first shows its small copy at once and turns sharp in place, and the others stay small", async ({ browser, context, page }) => {
  const { photos } = await findTwoWidePhotos(browser, page);
  let letGo = () => {};
  const isLetGo = new Promise<void>((resolve) => (letGo = resolve));
  const held: string[] = [];
  await context.route(/\/photos\/[^/]+\/display$/, async (route) => {
    held.push(route.request().url());
    await isLetGo;
    await route.fallback();
  });
  await page.reload();
  const [first, second] = [page.locator("#found-grid img").nth(0), page.locator("#found-grid img").nth(1)];
  await expect(page.locator("#found-progress")).toHaveText("Checked 3 of 3");
  await expect(page.locator("#found-grid .leads button.open")).toHaveAttribute("data-id", photos[0]!);
  await expect.poll(() => held.length).toBe(1);
  await expect(first).toHaveClass(/loaded/);
  await expect(first).toHaveAttribute("src", new RegExp(`/${photos[0]}/thumb$`));
  const before = [await first.boundingBox(), await second.boundingBox()];

  letGo();
  await expect(first).toHaveAttribute("src", new RegExp(`/${photos[0]}/display$`));
  await expect(second).toHaveAttribute("src", new RegExp(`/${photos[1]}/thumb$`));
  expect([await first.boundingBox(), await second.boundingBox()]).toEqual(before);
  expect(held).toHaveLength(1);
});

test("a phone that asks to save data keeps the small copy of the wide photo", async ({ browser, page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
  const { photos, bigger } = await findTwoWidePhotos(browser, page);
  const first = page.locator("#found-grid .leads img");
  await expect(first).toHaveClass(/loaded/);
  await expect(first).toHaveAttribute("src", new RegExp(`/${photos[0]}/thumb$`));
  expect(bigger).toEqual([]);
});
