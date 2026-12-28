import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page, type TestInfo } from "./test";
import { hostEvent, type HostEvent } from "./host-event";
import { distinct } from "./worker";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const LAPTOP = { width: 1280, height: 800 };
const PHOTOS_ONLY_FROM_HOST = "just_me = 1, event_date = date('now', '+5 days')";

test.use({ viewport: LAPTOP });

async function photoFolder(info: TestInfo, count: number): Promise<string> {
  const folder = info.outputPath("wedding");
  const edits = join(folder, "edits");
  await mkdir(edits, { recursive: true });
  for (let i = 0; i < count; i++) await writeFile(join(i % 2 === 0 ? folder : edits, `IMG_${i}.png`), distinct(PNG));
  await writeFile(join(folder, "IMG_0.CR3"), "raw");
  await writeFile(join(edits, "IMG_1.xmp"), "edits");
  await writeFile(join(folder, "._IMG_0.png"), "camera card");
  await writeFile(join(folder, ".DS_Store"), "finder");
  return folder;
}

function photographerEvent(browser: Parameters<typeof hostEvent>[0], name: string): Promise<HostEvent> {
  return hostEvent(browser, { name, settings: PHOTOS_ONLY_FROM_HOST, viewport: LAPTOP });
}

// Safari and Firefox can't open a folder again later, so there it is picked like any other files. e2e/folder-resume.spec.ts covers Chrome's way.
async function pickLikeSafari(host: Page): Promise<void> {
  await host.addInitScript(() => Reflect.deleteProperty(window, "showDirectoryPicker"));
}

async function pickFolder(host: Page, folder: string): Promise<void> {
  const chooser = host.waitForEvent("filechooser");
  await host.getByRole("button", { name: "Add a folder" }).click();
  await (await chooser).setFiles(folder);
}

async function dropFolder(host: Page, folder: string): Promise<void> {
  const cdp = await host.context().newCDPSession(host);
  const drag = (type: "dragEnter" | "dragOver" | "drop") =>
    cdp.send("Input.dispatchDragEvent", { type, x: 600, y: 500, data: { items: [], files: [folder], dragOperationsMask: 1 } });
  await drag("dragEnter");
  await drag("dragOver");
  await expect(host.locator("#drop-hint")).toBeVisible();
  await drag("drop");
}

test("the photographer picks a whole folder days before the event, and only its photos are added", async ({ browser }, info) => {
  const { host, path } = await photographerEvent(browser, "Picked folder");
  const folder = await photoFolder(info, 12);
  await pickLikeSafari(host);
  await host.goto(path);
  await pickFolder(host, folder);
  await expect(host.locator("#toast-message")).toHaveText("Adding 12 photos. 2 other files were skipped, such as RAW files and videos.");
  await expect(host.locator("#status")).toHaveText("All 12 uploaded");
  await expect(host.locator("#grid button.open")).toHaveCount(12);
  await expect(host.locator("#grid .uploading")).toHaveCount(0);

  const chooser = host.waitForEvent("filechooser");
  await host.getByRole("button", { name: "Add photos" }).click();
  expect(await (await chooser).element().evaluate((input: HTMLInputElement) => input.webkitdirectory)).toBe(false);
});

test("a dropped folder with more photos than the browser lists at once is added whole", async ({ browser }, info) => {
  test.setTimeout(90_000);
  const { host, path } = await photographerEvent(browser, "Dropped folder");
  const folder = await photoFolder(info, 210);
  await host.goto(path);
  await dropFolder(host, folder);
  await expect(host.locator("#toast-message")).toHaveText("Adding 210 photos. 2 other files were skipped, such as RAW files and videos.");
  await expect(host.locator("#status")).toHaveText("All 210 uploaded", { timeout: 80_000 });
});

test("a folder carries on after the photographer closes the page and opens it again", async ({ browser }, info) => {
  const { host, path } = await photographerEvent(browser, "Closed laptop");
  const context = host.context();
  const folder = await photoFolder(info, 30);
  await context.route("**/photos", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await pickLikeSafari(host);
  await host.goto(path);
  await pickFolder(host, folder);
  await expect(host.locator("#grid .uploading")).toHaveCount(30);
  const savedOnLaptop = () =>
    host.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("photoji-unsent");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const count = await new Promise<number>((resolve, reject) => {
        const request = db.transaction("unsent").objectStore("unsent").count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.close();
      return count;
    });
  await expect.poll(savedOnLaptop).toBe(30);
  await host.close();

  await context.unroute("**/photos");
  const later = await context.newPage();
  await later.goto(path);
  await expect(later.locator("#status")).toHaveText("All 30 uploaded");
  await expect(later.locator("#grid button.open")).toHaveCount(30);
});

test("the folder button is only for the host on a computer", async ({ browser, page }) => {
  const { host, path } = await photographerEvent(browser, "Folder button");
  await host.goto(path);
  const button = host.getByRole("button", { name: "Add a folder" });
  const add = host.getByRole("button", { name: "Add photos" });
  await expect(button).toBeInViewport({ ratio: 1 });
  const folderBox = (await button.boundingBox())!;
  const addBox = (await add.boundingBox())!;
  expect(folderBox.x + folderBox.width).toBeLessThanOrEqual(addBox.x);
  expect(Math.abs(folderBox.y + folderBox.height / 2 - (addBox.y + addBox.height / 2))).toBeLessThan(4);
  await host.setViewportSize({ width: 390, height: 800 });
  await expect(button).toBeHidden();

  await page.goto(path);
  await expect(page.getByRole("button", { name: "Add a folder" })).toHaveCount(0);
});
