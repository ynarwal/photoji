import { randomBytes } from "node:crypto";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";
import { eventPaid, sendStripeEvent } from "./stripe";
import { expect, test } from "./test";
import { distinct, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const FREE_PHOTOS = 200;
const PAID_PHOTOS = 5_000;
const ROOM_IS_NOTICED = { timeout: 25_000 };

function fill(eventId: number, photos: number): void {
  runSql(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ${photos})
    INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT lower(hex(randomblob(16))), ${eventId}, 'Zoe', 'image/jpeg', 1 FROM seq`);
}

function photosIn(eventId: number): number {
  const [counted] = JSON.parse(runSql(`SELECT COUNT(*) AS n FROM photos WHERE event_id = ${eventId}`)) as { results: { n: number }[] }[];
  return counted!.results[0]!.n;
}

const pngs = (count: number) => Array.from({ length: count }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: distinct(PNG) }));

test("the host of a full free event is told near the top of the page, can upgrade from it, and the notice goes once there is room", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Full", settings: "plan = 'free'" });
  fill(id, FREE_PHOTOS);
  await host.goto(`/host/events/${id}`);

  const card = host.locator(".upgrade-card");
  const notice = host.locator("#photos-full");
  await expect(card.locator(".count")).toHaveText("200 of 200 photos");
  await expect(notice).toHaveText("This event is full, so nobody can add more photos.");
  const noticeTop = (await notice.boundingBox())!.y;
  const shareTop = (await host.locator("#share").boundingBox())!.y;
  expect(noticeTop).toBeLessThan(shareTop);

  const upgrade = card.getByRole("button", { name: /^Upgrade/ });
  expect((await upgrade.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await upgrade.click();
  await expect(host.locator("#upgrade-sheet")).toBeVisible();
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  runSql(`DELETE FROM photos WHERE rowid = (SELECT MAX(rowid) FROM photos WHERE event_id = ${id})`);
  await host.goto(`/host/events/${id}`);
  await expect(host.locator("#share")).toBeVisible();
  await expect(host.locator("#photos-full")).toHaveCount(0);
});

test("a full paid event says to delete photos, with no upgrade button", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Full and paid", settings: "plan = 'paid'" });
  fill(id, PAID_PHOTOS);
  await host.goto(`/host/events/${id}`);

  const card = host.locator(".upgrade-card");
  await expect(card.locator(".count")).toHaveText("5,000 of 5,000 photos");
  await expect(card).toContainText("To make room, open your event and delete photos you don’t need.");
  await expect(card.getByRole("button")).toHaveCount(0);
});

test("a guest's photos that don't fit wait on their phone, and are sent once the host has paid", async ({ browser, page }) => {
  const { id, path } = await hostEvent(browser, { name: "Fills up", settings: "plan = 'free'" });
  fill(id, FREE_PHOTOS - 1);
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(pngs(12));

  const card = page.locator("#room");
  await expect(card).toContainText("This event is full, and 11 photos are waiting. Keep this page open, and they’re sent once the host makes room.");
  await expect(card.getByRole("link")).toHaveCount(0);
  await expect(page.locator("#status")).toContainText("11 photos waiting for room, tap to try again");
  expect(photosIn(id)).toBe(FREE_PHOTOS);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  expect(await sendStripeEvent(eventPaid(`guest_waits_${RUN}`, id))).toBe(204);
  await expect(card).toBeHidden(ROOM_IS_NOTICED);
  await expect(page.locator("#status")).toHaveText("All 12 uploaded", ROOM_IS_NOTICED);
  expect(photosIn(id)).toBe(FREE_PHOTOS + 11);
});

test("an event made before pricing never says it is full", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "From before", settings: "plan = 'before_pricing'" });
  fill(id, FREE_PHOTOS + 1);
  await host.goto(`/host/events/${id}`);

  await expect(host.locator("#share")).toBeVisible();
  await expect(host.locator("#photos-full")).toHaveCount(0);
  await expect(host.locator("body")).not.toContainText("This event is full");
});
