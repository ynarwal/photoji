import { expect, test, type Browser, type Page } from "./test";
import { addPhotosToEvent, hostEvent } from "./host-event";
import { eventPaid, sendStripeEvent } from "./stripe";
import { distinct, runSql } from "./worker";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const LAPTOP = { width: 1280, height: 800 };
const PHOTOS_ONLY_FROM_HOST = "just_me = 1, event_date = date('now', '+5 days')";
const PHOTOS = 24;
const ALL_SENT = { timeout: 20_000 };

test.use({ viewport: LAPTOP });

type Answer = "granted" | "denied";
type FolderAccess = { folderAnswer: Answer; isFolderTaken?: boolean };

function standInForPicker(isRemembered: boolean): void {
  const isBlankPage = !isSecureContext;
  if (isBlankPage) return;
  let isAllowed = isRemembered;
  const requestLock = LockManager.prototype.request;
  LockManager.prototype.request = function (this: LockManager, name: string, options: LockOptions, work: LockGrantedCallback<unknown>) {
    return requestLock.call(this, name, options, (lock) => {
      if (lock === null) Object.assign(window, { isFolderTaken: true });
      return work(lock);
    });
  } as typeof requestLock;
  Object.assign(window, { folderAnswer: "granted" } satisfies FolderAccess);
  Object.assign(FileSystemDirectoryHandle.prototype, {
    queryPermission: async () => (isAllowed ? "granted" : "prompt"),
    requestPermission: async () => {
      const answer = (window as unknown as FolderAccess).folderAnswer;
      isAllowed = answer === "granted";
      return answer;
    },
  });
  Object.assign(window, {
    showDirectoryPicker: async () => {
      isAllowed = true;
      return (await navigator.storage.getDirectory()).getDirectoryHandle("Wedding");
    },
  });
}

async function photographer(browser: Browser, { isRemembered = false, plan = "paid" } = {}): Promise<{ host: Page; path: string; id: number }> {
  const event = await hostEvent(browser, { name: "Folder", settings: `${PHOTOS_ONLY_FROM_HOST}, plan = '${plan}'`, viewport: LAPTOP });
  await event.host.context().addInitScript(standInForPicker, isRemembered);
  return event;
}

async function fillFolder(page: Page, count: number): Promise<void> {
  const files = Array.from({ length: count }, () => distinct(PNG).toString("base64"));
  await page.evaluate(async (files) => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle("Wedding", { create: true });
    for (const [i, base64] of files.entries()) {
      const file = await folder.getFileHandle(`IMG_${i}.png`, { create: true });
      const writer = await file.createWritable();
      await writer.write(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
      await writer.close();
    }
  }, files);
}

const addFolder = (page: Page) => page.getByRole("button", { name: "Add a folder" }).click();
const card = (page: Page) => page.getByRole("region", { name: "Unfinished upload" });

function copiesKept(page: Page): Promise<number> {
  return page.evaluate(async () => {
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
}

async function uploadSome(host: Page, path: string, sent: number): Promise<void> {
  let uploads = 0;
  await host.route("**/photos", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    uploads += 1;
    return uploads <= sent ? route.continue() : route.abort();
  });
  await host.goto(path);
  await fillFolder(host, PHOTOS);
  await addFolder(host);
  await expect(host.locator("#grid button.open")).toHaveCount(sent);
}

async function closeAndOpenAgain(host: Page, path: string): Promise<Page> {
  const context = host.context();
  await context.setOffline(true);
  await host.close();
  await context.setOffline(false);
  const later = await context.newPage();
  await later.goto(path);
  return later;
}

test("a folder closed halfway carries on after one press, without a copy of any photo", async ({ browser }) => {
  const { host, path } = await photographer(browser);
  await uploadSome(host, path, 5);
  await expect(host.locator("#upload-detail")).toHaveText("19 left. If you close this page, open it again and press Continue.");
  expect(await copiesKept(host)).toBe(0);
  const later = await closeAndOpenAgain(host, path);
  await expect(card(later)).toContainText("19 photos from “Wedding” aren’t uploaded yet.");
  await expect(later.locator("#grid .uploading")).toHaveCount(0);

  await later.evaluate(() => Object.assign(window, { folderAnswer: "denied" }));
  await later.getByRole("button", { name: "Continue" }).click();
  await expect(card(later)).toContainText("19 photos from “Wedding” aren’t uploaded yet.");

  await later.evaluate(() => Object.assign(window, { folderAnswer: "granted" }));
  await later.getByRole("button", { name: "Continue" }).click();
  await expect(card(later)).toBeHidden();
  await expect(later.locator("#status")).toHaveText(`All ${PHOTOS} uploaded`, ALL_SENT);
  await expect(later.locator("#grid button.open")).toHaveCount(PHOTOS);

  await later.reload();
  await expect(later.locator("#grid button.open")).toHaveCount(PHOTOS);
  await expect(card(later)).toBeHidden();
});

test("a folder carries on by itself when the browser remembers it may read it", async ({ browser }) => {
  const { host, path } = await photographer(browser, { isRemembered: true });
  await uploadSome(host, path, 5);
  const later = await closeAndOpenAgain(host, path);
  await expect(later.locator("#status")).toHaveText(`All ${PHOTOS} uploaded`, ALL_SENT);
  await expect(card(later)).toBeHidden();
});

test("a second tab doesn't offer a folder the first is still uploading", async ({ browser }) => {
  const { host, path } = await photographer(browser);
  await uploadSome(host, path, 5);
  const second = await host.context().newPage();
  await second.goto(path);
  await second.waitForFunction(() => (window as unknown as FolderAccess).isFolderTaken);
  await expect(second.locator("#grid button.open")).toHaveCount(5);
  await expect(card(second)).toBeHidden();
});

test("a folder that can't be opened says so, and can be left out for good", async ({ browser }) => {
  const { host, path } = await photographer(browser);
  await uploadSome(host, path, 5);
  const later = await closeAndOpenAgain(host, path);
  await later.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry("Wedding", { recursive: true }));
  await later.getByRole("button", { name: "Continue" }).click();
  await expect(card(later)).toContainText("Couldn’t open “Wedding”. If it’s on a drive or card, connect it, then press Continue.");
  await later.getByRole("button", { name: "Leave them out" }).click();
  await expect(card(later)).toBeHidden();
  await later.reload();
  await expect(later.locator("#grid button.open")).toHaveCount(5);
  await expect(card(later)).toBeHidden();
});

test("a photo that can't be read any more says to connect its drive", async ({ browser }) => {
  const { host, path } = await photographer(browser);
  let release = () => {};
  const isUnplugged = new Promise<void>((resolve) => (release = resolve));
  await host.route("**/photos", async (route) => {
    if (route.request().method() === "POST") await isUnplugged;
    return route.continue();
  });
  await host.goto(path);
  await fillFolder(host, PHOTOS);
  const firstUpload = host.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/photos"));
  await addFolder(host);
  await firstUpload;
  await host.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry("Wedding", { recursive: true }));
  release();
  await expect(host.locator("#status")).toContainText("didn’t upload, tap to retry");
  await host.locator('.uploading[data-state="failed"] button.local').first().click();
  await expect(host.locator("#unsent-reason")).toContainText(/Couldn’t read IMG_\d+\.png\. If it’s on a drive or card, connect it and try again\./);
});

test("a folder added again sends only what the event doesn't have, without opening the rest", async ({ browser }) => {
  const { host, path, id } = await photographer(browser);
  await host.goto(path);
  await fillFolder(host, PHOTOS);
  await addFolder(host);
  await expect(host.locator("#status")).toHaveText(`All ${PHOTOS} uploaded`, ALL_SENT);
  await expect(host.locator("#grid button.open")).toHaveCount(PHOTOS);
  runSql(`DELETE FROM photos WHERE id = (SELECT id FROM photos WHERE event_id = ${id} LIMIT 1)`);

  await host.reload();
  const asked: string[] = [];
  host.on("request", (request) => {
    if (request.method() === "POST" && /\/photos(\/known)?$/.test(request.url())) asked.push(new URL(request.url()).pathname.split("/").pop()!);
  });
  await addFolder(host);
  await expect(host.locator("#status")).toHaveText(`All ${PHOTOS} uploaded`, ALL_SENT);
  await expect(host.locator("#grid button.open")).toHaveCount(PHOTOS);
  expect(asked).toEqual(["known", "photos"]);
});

test("running out of storage is said out loud, and every photo is still sent", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "No room", settings: PHOTOS_ONLY_FROM_HOST, viewport: LAPTOP });
  await host.addInitScript(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (this: IDBObjectStore, ...args: Parameters<typeof add>) {
      const request = add.apply(this, args);
      if (this.name === "unsent") this.transaction.abort();
      return request;
    };
    Object.defineProperty(IDBTransaction.prototype, "error", { get: () => new DOMException("No room left.", "QuotaExceededError") });
  });
  await host.goto(path);
  let release = () => {};
  const isTold = new Promise<void>((resolve) => (release = resolve));
  await host.route("**/photos", async (route) => {
    if (route.request().method() === "POST") await isTold;
    return route.continue();
  });
  await host.locator("#pick").setInputFiles(Array.from({ length: PHOTOS }, (_, i) => ({ name: `IMG_${i}.png`, mimeType: "image/png", buffer: distinct(PNG) })));
  await expect(host.locator("#toast-message")).toHaveText("This browser has no room to keep all your photos. Leave this page open until they’re uploaded.");
  await expect(host.locator("#upload-detail")).toContainText("Keep this page open. If it closes, add the same photos again: the ones already uploaded are skipped.");
  release();
  await expect(host.locator("#status")).toHaveText(`All ${PHOTOS} uploaded`, ALL_SENT);
});

test("a folder too big for a free event says so, waits for the photographer to pay, and carries on without choosing it again", async ({ browser }) => {
  const { host, path, id } = await photographer(browser, { plan: "free" });
  const stored = 195;
  addPhotosToEvent(path, stored);
  const saved = () => (JSON.parse(runSql(`SELECT COUNT(*) AS n FROM photos WHERE event_id = ${id}`)) as { results: { n: number }[] }[])[0]!.results[0]!.n;
  let release = () => {};
  const isTold = new Promise<void>((resolve) => (release = resolve));
  await host.route("**/photos", async (route) => {
    if (route.request().method() === "POST") await isTold;
    return route.continue();
  });
  await host.goto(path);
  await fillFolder(host, PHOTOS);
  await addFolder(host);

  const room = host.locator("#room");
  await expect(room).toContainText("24 photos to add, and this free event has room for 5. Upgrade once, and the rest carry on by themselves.");
  release();
  await expect(room).toContainText("This free event is full, and 19 photos are waiting. Upgrade once, and the rest carry on by themselves.");
  await expect.poll(saved).toBe(200);
  const [plans] = await Promise.all([host.context().waitForEvent("page"), room.getByRole("link", { name: "Upgrade for $19" }).click()]);
  await expect(plans.locator("#upgrade-sheet")).toBeVisible();

  expect(await sendStripeEvent(eventPaid(`folder_${id}`, id))).toBe(204);
  await plans.close();
  await expect(host.locator("#status")).toHaveText(`All ${PHOTOS} uploaded`, { timeout: 30_000 });
  await expect(room).toBeHidden();
  expect(saved()).toBe(stored + PHOTOS);
});
