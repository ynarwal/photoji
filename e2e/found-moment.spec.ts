import { type BrowserContext, expect, type Page, test } from "./test";
import { standInFaceWorker } from "./face-stand-in";
import { hostEvent } from "./host-event";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function openEvent(browser: Parameters<typeof hostEvent>[0], page: Page): Promise<string[]> {
  const { path } = await hostEvent(browser, { name: "Found moment", photos: 3, settings: "just_me = 1, faces_enabled = 1" });
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Find your photos" })).toBeVisible();
  return page.locator("#grid button.open").evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute("data-id")!));
}

async function holdPhotoChecks(context: BrowserContext): Promise<() => void> {
  let letGo = () => {};
  const isLetGo = new Promise<void>((resolve) => (letGo = resolve));
  await context.route(/\/photos\/[0-9a-f-]+\/thumb$/, async (route) => {
    if (route.request().resourceType() === "fetch") await isLetGo;
    await route.continue();
  });
  return letGo;
}

async function takeSelfie(page: Page): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#found-start").getByRole("button", { name: "Take a selfie" }).click();
  await (await chooser).setFiles({ name: "selfie.png", mimeType: "image/png", buffer: PNG });
}

test("the guest's selfie stays up with the loop round it until the first photo is ready, and then the loop is in the heading", async ({ browser, context, page }) => {
  const ids = await openEvent(browser, page);
  await standInFaceWorker(context, ids.slice(0, 2));
  const letGo = await holdPhotoChecks(context);
  const sent: string[] = [];
  context.on("request", (request) => request.method() !== "GET" && sent.push(`${new URL(request.url()).pathname.split("/").at(-1)} ${request.postData()}`));

  await takeSelfie(page);
  await expect(page.getByText("Looking for you…")).toBeVisible();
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
