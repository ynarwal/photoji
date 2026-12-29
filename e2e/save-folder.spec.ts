import { hostEvent } from "./host-event";
import { fingerprints, savedFile, takeShots, expectAllAdded, type Shot } from "./photo-journey";
import { type Browser, devices, expect, type Page, test } from "./test";
import { runSql } from "./worker";

test.use({ ...devices["Desktop Chrome"], expectedBrowserErrors: /(?!)/ });
test.setTimeout(90_000);

type FolderWindow = Window & { pickerRefusal?: string };

// Stands in for the folder the guest picks, with real file handles: the browser's private folder for this site.
async function giveFolder(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pick = async () => {
      const { pickerRefusal } = window as FolderWindow;
      if (pickerRefusal) throw new DOMException("No folder", pickerRefusal);
      return navigator.storage.getDirectory();
    };
    Object.defineProperty(window, "showDirectoryPicker", { value: pick });
  });
}

async function filesInFolder(page: Page): Promise<{ name: string; bytes: Buffer }[]> {
  const files = await page.evaluate(async () => {
    const found: { name: string; bytes: number[] }[] = [];
    for await (const entry of (await navigator.storage.getDirectory()).values()) {
      if (entry.kind !== "file") continue;
      const file = await (entry as FileSystemFileHandle).getFile();
      found.push({ name: entry.name, bytes: [...new Uint8Array(await file.arrayBuffer())] });
    }
    return found;
  });
  return files.map(({ name, bytes }) => ({ name, bytes: Buffer.from(bytes) }));
}

async function eventWithShots(browser: Browser, name: string, count: number): Promise<{ id: number; path: string; shots: Shot[] }> {
  const { host, id, path } = await hostEvent(browser, { name });
  await host.goto(path);
  const shots = await takeShots(host, count);
  await host.locator("#pick").setInputFiles(shots);
  await expectAllAdded(host, count);
  return { id, path, shots };
}

const buffers = (shots: Shot[]) => shots.map((shot) => shot.buffer);
const said = (page: Page) => page.locator("#toast-message");

async function saveAll(page: Page): Promise<void> {
  await page.locator("#download-all").click();
  await page.getByRole("button", { name: "Save to a folder" }).click();
}

test("every photo is saved to a folder as its own file, and a second save fetches nothing", async ({ browser, page }) => {
  const { path, shots } = await eventWithShots(browser, "Folder", 6);
  await giveFolder(page);
  await page.goto(path);
  await saveAll(page);
  await expect(said(page)).toHaveText("Saved 6 photos to the folder.");
  await expect(page.locator("#download-sheet")).toBeHidden();
  const files = await filesInFolder(page);
  expect(fingerprints(files.map((file) => file.bytes))).toEqual(fingerprints(buffers(shots)));
  for (const { name } of files) expect(name).toMatch(/^folder-[0-9a-f]{8}\.jpg$/);

  const fetched: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/original")) fetched.push(request.url());
  });
  await saveAll(page);
  await expect(said(page)).toHaveText("All 6 photos were already in the folder.");
  expect(fetched).toEqual([]);
});

test("the zip is still beside the folder", async ({ browser, page }) => {
  const { path } = await eventWithShots(browser, "Zip beside", 1);
  await page.goto(path);
  await page.locator("#download-all").click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download a zip" }).click();
  expect((await downloading).suggestedFilename()).toMatch(/\.zip$/);
});

test("Stop keeps what is saved and leaves no half photo, and the same folder carries on", async ({ browser, page }) => {
  const { path, shots } = await eventWithShots(browser, "Stop", 6);
  await giveFolder(page);
  await page.goto(path);
  let answered = 0;
  await page.route("**/original*", async (route) => {
    if (answered++ < 2) await route.continue();
  });
  await saveAll(page);
  await expect(page.locator("#save-folder")).toHaveText("Saving 2 of 6");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(said(page)).toHaveText("Stopped. The folder has 2 of 6 photos. To carry on, save to the same folder again.");
  await expect(page.getByRole("button", { name: "Save to a folder" })).toBeEnabled();
  expect(await filesInFolder(page)).toHaveLength(2);

  await page.unroute("**/original*");
  await page.getByRole("button", { name: "Save to a folder" }).click();
  await expect(said(page)).toHaveText("Saved 4 photos to the folder. 2 were already there.");
  expect(fingerprints((await filesInFolder(page)).map((file) => file.bytes))).toEqual(fingerprints(buffers(shots)));
});

test("a save goes on while its sheet is closed, and opening the sheet again finds the Stop button", async ({ browser, page }) => {
  const { path } = await eventWithShots(browser, "Closed sheet", 2);
  await giveFolder(page);
  await page.goto(path);
  await page.route("**/original*", () => {});
  await saveAll(page);
  await expect(page.locator("#save-folder")).toHaveText("Saving 0 of 2");
  await page.locator("#download-close").click();
  await page.locator("#download-all").click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(said(page)).toHaveText("Stopped. The folder has 0 of 2 photos. To carry on, save to the same folder again.");
});

test("a full disk, a lost connection and a folder that can't be used each say what happened and what to do", async ({ browser, page }) => {
  const { path } = await eventWithShots(browser, "Trouble", 1);
  await giveFolder(page);
  await page.goto(path);

  await page.evaluate(() => Object.assign(window, { pickerRefusal: "AbortError" }));
  await saveAll(page);
  await expect(said(page)).toHaveText("No folder was chosen, so nothing was saved.");
  await page.evaluate(() => Object.assign(window, { pickerRefusal: "NotAllowedError" }));
  await page.getByRole("button", { name: "Save to a folder" }).click();
  await expect(said(page)).toHaveText("The browser didn’t let this page save to a folder. Try another folder, or download the zip.");
  await page.evaluate(() => Object.assign(window, { pickerRefusal: "" }));

  await page.route("**/original*", (route) => route.abort());
  await page.getByRole("button", { name: "Save to a folder" }).click();
  await expect(said(page)).toHaveText("The connection was lost. The folder has 0 of 1 photo. Check your signal, then save to the same folder again to carry on.", { timeout: 15_000 });
  await page.unroute("**/original*");

  await page.evaluate(() => {
    FileSystemFileHandle.prototype.createWritable = () => Promise.reject(new DOMException("Full", "QuotaExceededError"));
  });
  await page.getByRole("button", { name: "Save to a folder" }).click();
  await expect(said(page)).toHaveText("The disk is full. The folder has 0 of 1 photo. Free up some space, then save to the same folder again to carry on.");
  expect(await filesInFolder(page)).toEqual([]);
});

test("a photo deleted or still arriving is left out of the folder, as it is of the zip, and the page says so", async ({ browser, page }) => {
  const { id, path } = await eventWithShots(browser, "Left out", 3);
  await giveFolder(page);
  await page.goto(path);
  runSql(`UPDATE photos SET awaiting_original = 1 WHERE id = (SELECT id FROM photos WHERE event_id = ${id} ORDER BY created_at, id LIMIT 1)`);
  let isFirst = true;
  await page.route("**/original*", async (route) => {
    const response = await route.fetch();
    if (response.ok() && isFirst) {
      isFirst = false;
      await route.fulfill({ status: 404, body: "" });
    } else {
      await route.fulfill({ response });
    }
  });
  await saveAll(page);
  await expect(said(page)).toHaveText(
    "Saved 1 photo to the folder. 1 photo was left out, because the event no longer has it. 1 photo was left out, because the full size hasn’t arrived yet. Try again later to get it.",
  );
});

test("picked photos go to the folder alone, and one photo saves as itself", async ({ browser, page }) => {
  const { path, shots } = await eventWithShots(browser, "Picked", 3);
  await giveFolder(page);
  await page.goto(path);
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.locator("#grid button.open").nth(0).click();

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download 1" }).click();
  const one = await downloading;
  expect(one.suggestedFilename()).toMatch(/^picked-[0-9a-f]{8}\.jpg$/);
  expect(fingerprints(buffers(shots))).toContain(fingerprints([await savedFile(one)])[0]);

  await page.locator("#grid button.open").nth(1).click();
  await page.getByRole("button", { name: "Download 2" }).click();
  await expect(page.locator("#download-title")).toHaveText("Download 2 photos");
  await page.getByRole("button", { name: "Save to a folder" }).click();
  await expect(said(page)).toHaveText("Saved 2 photos to the folder.");
  expect(await filesInFolder(page)).toHaveLength(2);

  await page.locator("#select-cancel").click();
  await page.locator("#download-all").click();
  await expect(page.locator("#download-title")).toHaveText("Download all photos");
  await expect(page.locator("#download-summary")).toBeVisible();
  await expect(page.locator("#download-start")).toHaveAttribute("href", /\/photos\.zip$/);
});
