import { expect, test, type Page } from "./test";
import { addPhotosToEvent, hostEvent } from "./host-event";
import { goToHostPage } from "./host-pages";
import { joinAs } from "./join";
import { distinct, runSql, TODAY } from "./worker";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const IN_FIVE_DAYS = "event_date = date('now', '+5 days')";
const DAY_MS = 86_400_000;
const ROOM_IS_NOTICED = { timeout: 25_000 };

const addButton = (page: Page) => page.getByRole("button", { name: "Add photos" });
const dateIn = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);

async function openDetails(host: Page, id: number) {
  await host.goto(`/host/events/${id}`);
  await goToHostPage(host, "Settings");
  await host.getByRole("button", { name: /^Name and date/ }).click();
  return host.locator("#details-sheet");
}

test("a guest can try an event out before it starts, until it holds 10 photos", async ({ browser }) => {
  const { path } = await hostEvent(browser, { name: "Trying early", photos: 9, settings: IN_FIVE_DAYS });
  const guest = await (await browser.newContext({ viewport: { width: 320, height: 640 } })).newPage();
  await guest.goto(path);
  const tryOut = guest.locator("#try-out");
  await expect(tryOut).toContainText(/^Starts [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2,3}( \d{4})?\. Until the day before, it takes up to 10 photos, to try it out\.$/);
  await expect(tryOut).toBeInViewport({ ratio: 1 });
  await expect(guest.locator("#before-start")).toBeHidden();
  await expect(guest.getByRole("button", { name: "Take a photo" })).toBeVisible();
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("#status")).toHaveText(/uploaded/);

  await guest.locator("#pick").setInputFiles({ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("#status")).toHaveText("1 photo waiting until uploading opens, tap to try again");
  const room = guest.locator("#room");
  await expect(room).toContainText("1 photo has to wait. This event hasn’t started, so it holds up to 10 photos.");
  await expect(room).toContainText("and you can add photos from the day before.");
  await expect(room).not.toContainText("change the date");
});

test("once the 10 photos are used a guest sees when the event starts and can't add more, until the host changes the date to today", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Early birds", photos: 10, settings: IN_FIVE_DAYS });
  const guest = await (await browser.newContext({ viewport: { width: 320, height: 640 } })).newPage();
  await guest.goto(path);
  const startDate = guest.locator("#before-start");
  await expect(startDate).toContainText(/^Starts [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2,3}( \d{4})?\. You can add photos from the day before\.$/);
  await expect(startDate).toBeInViewport({ ratio: 1 });
  await expect(guest.locator("#try-out")).toBeHidden();
  await expect(addButton(guest)).toBeHidden();
  await expect(guest.getByRole("button", { name: "Take a photo" })).toBeHidden();
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await host.goto(`/host/events/${id}`);
  await expect(host.locator("#not-started")).toContainText("Until the day before, you and your guests can add up to 10 photos in all, to try it out.");
  await expect(host.locator("#not-started")).toContainText("To open it now, change the date to today or earlier in Edit event.");
  const details = await openDetails(host, id);
  await details.getByLabel("Date", { exact: true }).fill(TODAY);
  await details.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast-message")).toHaveText("Name and date saved.");
  await host.goto(`/host/events/${id}`);
  await expect(host.locator("#not-started")).toHaveCount(0);

  await guest.reload();
  await expect(startDate).toHaveCount(0);
  await joinAs(guest, "Cleo");
  await guest.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(guest.locator("#grid figure")).toHaveCount(11);
  await expect(guest.locator("#status")).toHaveText(/uploaded/);
});

test("a page left open since before the event hides the buttons by itself once the 10 photos are used, and shows them once it starts", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Left open", photos: 9, settings: IN_FIVE_DAYS });
  const guest = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  await guest.clock.install();
  await guest.goto(path);
  const camera = guest.getByRole("button", { name: "Take a photo" });
  const nextCheck = async () => {
    const checked = guest.waitForResponse((response) => response.url().includes("/slideshow/photos"));
    await guest.clock.fastForward(5 * 60_000);
    await checked;
  };
  await expect(guest.locator("#try-out")).toBeVisible();
  await expect(addButton(guest)).toBeVisible();

  addPhotosToEvent(path, 1);
  await nextCheck();
  await expect(guest.locator("#before-start")).toBeVisible();
  await expect(guest.locator("#try-out")).toBeHidden();
  await expect(addButton(guest)).toBeHidden();
  await expect(camera).toBeHidden();

  const details = await openDetails(host, id);
  await details.getByLabel("Date", { exact: true }).fill(TODAY);
  await details.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast-message")).toHaveText("Name and date saved.");

  await nextCheck();
  await expect(guest.locator("#before-start")).toBeHidden();
  await expect(guest.locator("#try-out")).toBeHidden();
  await expect(addButton(guest)).toBeVisible();
  await expect(camera).toBeVisible();
});

test("the host tries out 10 photos before the event starts, and the next one says how to add more", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Trying it out", photos: 9, settings: IN_FIVE_DAYS });
  await host.goto(path);
  await expect(host.locator("#before-start")).toHaveCount(0);
  await host.locator("#pick").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(host.locator("#status")).toHaveText(/uploaded/);

  await host.locator("#pick").setInputFiles({ name: "b.png", mimeType: "image/png", buffer: distinct(PNG) });
  await expect(host.locator("#status")).toHaveText("1 photo waiting until uploading opens, tap to try again");
  await expect(host.locator("#room")).toContainText("1 photo has to wait. This event hasn’t started, so it holds up to 10 photos.");
  await expect(host.locator("#room")).toContainText("To open it now, change the date to today or earlier in Edit event.");
});

test("a photographer's photos past 10 wait without looking like a fault, survive a reload, and are sent once the date is moved to today", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Uploads early", settings: `just_me = 1, ${IN_FIVE_DAYS}` });
  await host.goto(`/host/events/${id}`);
  await expect(host.locator("#not-started")).toContainText("Until the day before, you can add up to 10 photos, to try it out.");

  await host.goto(path);
  await host.locator("#pick").setInputFiles(Array.from({ length: 14 }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: distinct(PNG) })));
  const room = host.locator("#room");
  const waiting = host.locator("#grid .uploading");
  await expect(room).toContainText("4 photos have to wait.");
  await expect(room.getByRole("link")).toBeHidden();
  await expect(host.locator("#status")).toHaveText("4 photos waiting until uploading opens, tap to try again");
  await expect(waiting).toHaveCount(4);
  await expect(waiting.first().getByRole("img", { name: "Waiting until uploading opens" })).toBeVisible();
  await expect(host.locator('#grid .uploading[data-state="failed"]')).toHaveCount(0);
  await waiting.first().getByRole("button").click();
  await expect(host.locator("#unsent-reason")).toContainText("Waiting. This event hasn’t started");
  await host.keyboard.press("Escape");
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(runSql(`SELECT COUNT(*) AS n FROM upload_failures WHERE event_id = ${id}`)).toMatch(/"n": 0/);

  await host.reload();
  await expect(room).toContainText("4 photos have to wait.");
  await expect(waiting).toHaveCount(4);

  const settings = await host.context().newPage();
  const details = await openDetails(settings, id);
  await details.getByLabel("Date", { exact: true }).fill(TODAY);
  await details.getByRole("button", { name: "Save" }).click();
  await expect(settings.locator("#toast-message")).toHaveText("Name and date saved.");

  await expect(room).toBeHidden(ROOM_IS_NOTICED);
  await expect(host.locator("#status")).toHaveText("All 4 uploaded", ROOM_IS_NOTICED);
  await expect(host.locator("#grid button.open")).toHaveCount(14);
});

test("a new date for an event with more than 10 photos leaves the day it is deleted, and says so beside the date", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Full of photos", photos: 11, settings: `expires_at = ${Date.now() + 90 * DAY_MS}` });
  const details = await openDetails(host, id);
  await expect(details.locator("#expiry-note")).toContainText("so a new date changes what guests see, but not the day it’s deleted.");
  await details.getByLabel("Date", { exact: true }).fill(dateIn(300));
  await details.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast-message")).toHaveText("Name and date saved.");
  const after = await openDetails(host, id);
  await expect(after.getByLabel("Date", { exact: true })).toHaveValue(dateIn(300));
  await expect(host.locator(".appbar .dateline")).toContainText("90 days left");
});

test("an event's dates can change with 100 photos and are fixed with 101, while its name can still change", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Busy party" });
  addPhotosToEvent(path, 100);
  const open = await openDetails(host, id);
  await open.getByLabel("Date", { exact: true }).fill(dateIn(-1));
  await open.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast-message")).toHaveText("Name and date saved.");

  addPhotosToEvent(path, 1);
  const fixed = await openDetails(host, id);
  const date = fixed.getByLabel("Date", { exact: true });
  await expect(fixed).toContainText("This event has more than 100 photos, so its dates are fixed.");
  await expect(date).toHaveValue(dateIn(-1));
  await expect(date).not.toBeEditable();
  await expect(fixed.getByLabel("Ends on (optional)")).not.toBeEditable();

  await date.evaluate((input: HTMLInputElement, later) => {
    input.readOnly = false;
    input.value = later;
  }, dateIn(1));
  await fixed.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#toast")).toContainText("This event has more than 100 photos, so its dates are fixed.");

  const renamed = await openDetails(host, id);
  await renamed.getByRole("textbox", { name: "Event name" }).fill("Very busy party");
  await renamed.getByRole("button", { name: "Save" }).click();
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Very busy party");
  await expect(host.locator("#toast-message")).toHaveText("Name and date saved.");
});
