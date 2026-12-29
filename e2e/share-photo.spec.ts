import { photoFile } from "./photo-formats";
import { hostEvent, type HostEvent } from "./host-event";
import { joinAs } from "./join";
import { fingerprints, savedFile } from "./photo-journey";
import { catchShares, lastShared, shareCount } from "./share-sheet";
import { type Browser, devices, expect, type Page, test } from "./test";
import { distinct, runSql } from "./worker";

const PHOTO = { name: "mine.jpg", mimeType: "image/jpeg", buffer: photoFile("plain.jpg") };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const PHONE_WIDTHS = [320, 360, 390];
const HOST_PHONE_BAR = ["comments-btn", "like-full", "star-full", "download", "share-photo", "more-btn"];
const GUEST_PHONE_BAR = ["comments-btn", "like-full", "report", "copy-link", "download", "share-photo"];
const SMALLEST_TARGET = 44;

async function eventWithPhoto(browser: Browser, name: string): Promise<HostEvent> {
  const event = await hostEvent(browser, { name });
  await event.host.goto(event.path);
  await event.host.locator("#pick").setInputFiles(PHOTO);
  await expect(event.host.locator("button.open")).toHaveCount(1);
  return event;
}

async function openPhoto(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.locator("#grid button.open").first().click();
  await expect(page.locator("#viewer")).toBeVisible();
  await expect(page.locator("#slide-full")).not.toHaveClass(/loading/);
}

test("a guest and a host share the photo itself, with no link, and Download still saves the file", async ({ browser, page }) => {
  const { host, path } = await eventWithPhoto(browser, "Share the photo");
  for (const person of [host, page]) {
    await catchShares(person);
    await openPhoto(person, path);
    await person.getByRole("button", { name: "Share photo", exact: true }).click();
    await expect.poll(() => shareCount(person)).toBe(1);
    expect(fingerprints(await lastShared(person))).toEqual(fingerprints([PHOTO.buffer]));
    const downloading = person.waitForEvent("download");
    await person.getByRole("link", { name: "Download", exact: true }).click();
    expect(fingerprints([await savedFile(await downloading)])).toEqual(fingerprints([PHOTO.buffer]));
    expect(await shareCount(person)).toBe(1);
  }
});

test("a photo whose full size is still arriving is shared as the smaller copy, and says so", async ({ browser, page }) => {
  const { id, path } = await eventWithPhoto(browser, "Still arriving");
  runSql(`UPDATE photos SET awaiting_original = 1 WHERE event_id = ${id}`);
  await catchShares(page);
  await openPhoto(page, path);
  await page.locator("#share-photo").click();
  await expect.poll(() => shareCount(page)).toBe(1);
  await expect(page.locator("#toast-message")).toHaveText("This is a smaller copy, because the full size hasn’t arrived yet.");
});

test("a kind of file that can't be shared goes out as a smaller copy, and only a phone with a Download button is sent to it", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Not shareable" });
  await host.goto(path);
  await host.locator("#pick").setInputFiles({ name: "mine.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(host.locator("button.open")).toHaveCount(1);
  const words = "This is a smaller copy, because this kind of file can’t be shared.";
  for (const [device, said] of [["iPhone 15", words], ["Pixel 7", `${words} Download keeps the original.`]] as const) {
    const context = await browser.newContext({ userAgent: devices[device].userAgent, viewport: devices[device].viewport, reducedMotion: "reduce" });
    const page = await context.newPage();
    await catchShares(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "canShare", { value: (data: ShareData) => data.files?.[0]?.type !== "image/png" });
    });
    await openPhoto(page, path);
    await page.locator("#share-photo").click();
    await expect.poll(() => shareCount(page)).toBe(1);
    await expect(page.locator("#toast-message")).toHaveText(said);
  }
});

for (const device of ["Desktop Chrome", "Desktop Firefox"] as const) {
  test(`where files can't be shared, ${device} copies the picture itself to paste elsewhere`, async ({ browser, playwright }) => {
    const { path } = await eventWithPhoto(browser, `Copy in ${device}`);
    const { defaultBrowserType, ...options } = devices[device];
    const other = await playwright[defaultBrowserType].launch();
    try {
      const page = await other.newPage({ ...options, baseURL: test.info().project.use.baseURL, reducedMotion: "reduce" });
      await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
      if (defaultBrowserType === "chromium") await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await openPhoto(page, path);
      await page.getByRole("button", { name: "Copy photo" }).click();
      await expect(page.locator("#toast-message")).toHaveText("Photo copied. Paste it into a chat or an email.");
      if (defaultBrowserType !== "chromium") return;
      const pasted = await page.evaluate(async () => {
        const [item] = await navigator.clipboard.read();
        const picture = await createImageBitmap(await item!.getType("image/png"));
        return { types: item!.types, width: picture.width, height: picture.height };
      });
      const shown = await page.locator("#full").evaluate((img: HTMLImageElement) => ({ width: img.naturalWidth, height: img.naturalHeight }));
      expect(pasted).toEqual({ types: ["image/png"], ...shown });
    } finally {
      await other.close();
    }
  });
}

test("a browser that can neither share files nor copy a picture has Download alone", async ({ browser, page }) => {
  const { path } = await eventWithPhoto(browser, "Neither");
  await page.addInitScript(() => Object.defineProperty(window, "ClipboardItem", { value: undefined }));
  await openPhoto(page, path);
  await expect(page.locator("#share-photo")).toBeHidden();
  await expect(page.locator("#download")).toBeVisible();
});

test("every button in the viewer's bar fits a small phone in one row, for a guest and for a host", async ({ browser, page }) => {
  const { host, id, path } = await eventWithPhoto(browser, "Small bars");
  runSql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 128) INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) SELECT photos.id, 'guest-' || n.i, 'Guest', 1 FROM photos, n WHERE event_id = ${id}`);
  runSql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 128) INSERT INTO comments (photo_id, guest_name, body, created_at) SELECT photos.id, 'Guest', 'Lovely', 1 FROM photos, n WHERE event_id = ${id}`);
  await page.goto(path);
  await joinAs(page, "Bea");
  for (const [person, bar] of [[host, HOST_PHONE_BAR], [page, GUEST_PHONE_BAR]] as const) {
    await catchShares(person);
    for (const width of PHONE_WIDTHS) {
      await person.setViewportSize({ width, height: 640 });
      await openPhoto(person, path);
      await expect(person.locator("#like-full .n")).toHaveText("128");
      const boxes = [];
      for (const button of bar) {
        const pill = person.locator(`#${button}`);
        await expect(pill, `${button} at ${width}`).toBeVisible();
        const box = (await pill.boundingBox())!;
        expect(box.width, `${button} at ${width}`).toBeGreaterThanOrEqual(SMALLEST_TARGET);
        expect(await pill.evaluate((el) => el.scrollWidth <= el.clientWidth), `the words of ${button} at ${width}`).toBe(true);
        boxes.push({ button, ...box });
      }
      boxes.sort((a, b) => a.x - b.x);
      expect(new Set(boxes.map(({ y }) => Math.round(y))).size, `rows at ${width}`).toBe(1);
      for (const [i, box] of boxes.entries()) {
        const next = boxes[i + 1];
        expect(box.x + box.width, `${box.button} at ${width}`).toBeLessThanOrEqual(next ? next.x + 0.5 : width);
      }
    }
  }
});

test("on a laptop the host's buttons stay clear of the comments and leave room for the name", async ({ browser }) => {
  const { host, path } = await eventWithPhoto(browser, "Laptop bar");
  await host.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
  for (const width of [900, 1100, 1280, 1440, 1600]) {
    await host.setViewportSize({ width, height: 800 });
    await openPhoto(host, path);
    const panel = (await host.locator("#comments-panel").boundingBox())!;
    const last = (await host.locator("#share-photo").boundingBox())!;
    expect(last.x + last.width, `${width}`).toBeLessThanOrEqual(panel.x);
    const like = (await host.locator("#like-full").boundingBox())!;
    const name = (await host.locator("#who").boundingBox())!;
    expect(name.width, `${width}`).toBeGreaterThan(0);
    expect(name.x + name.width, `${width}`).toBeLessThanOrEqual(like.x);
  }
});
