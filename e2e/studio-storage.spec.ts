import { randomBytes } from "node:crypto";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";
import { expect, test, type Page } from "./test";
import { distinct, runSql } from "./worker";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const RUN = randomBytes(4).toString("hex");
const DAY_MS = 86_400_000;
const FULL_BYTES = 200 * 1000 ** 3;
const ROOM_IS_NOTICED = { timeout: 25_000 };

const pngs = (count: number) => Array.from({ length: count }, (_, i) => ({ name: `${i}.png`, mimeType: "image/png", buffer: distinct(PNG) }));
const fitsWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

function putOnFullPlan(id: number, name: string) {
  const until = Date.now() + 20 * DAY_MS;
  runSql(`INSERT INTO studios (email, customer_id, subscription_id, state, paid_until, works_until) SELECT host_email, 'cus_${name}_${RUN}', 'sub_${name}_${RUN}', 'active', ${until}, ${until} FROM events WHERE id = ${id}`);
  runSql(`UPDATE events SET plan = 'studio', studio_id = (SELECT id FROM studios WHERE email = host_email), expires_at = ${until}, photo_bytes = 0, copy_bytes = 0 WHERE id = ${id}`);
  runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan, studio_id, photo_bytes, copy_bytes)
    SELECT host_email, 'Last spring', date('now', '-30 days'), '${randomBytes(16).toString("hex")}', ${Date.now()}, ${until}, 'studio', studio_id, ${FULL_BYTES}, 0 FROM events WHERE id = ${id}`);
}

test("a guest's photos wait while the photographer's plan is full, and are sent once an event is deleted", async ({ browser, page }) => {
  const { host, id, path } = await hostEvent(browser, { name: "This spring", viewport: { width: 360, height: 740 } });
  putOnFullPlan(id, "guest");
  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#pick").setInputFiles(pngs(3));
  const card = page.locator("#room");
  await expect(card).toContainText("This event is full, and 3 photos are waiting. Keep this page open, and they’re sent once the host makes room.");
  await expect(card).not.toContainText("GB");

  await host.goto("/host");
  await expect(host.locator(".storage")).toContainText("200 of 200 GB used");
  await expect(host.locator(".storage")).toContainText("Full, so new uploads wait. Nothing is deleted to make room.");
  expect(await fitsWidth(host)).toBe(true);
  await host.getByRole("link", { name: "Manage Last spring" }).click();
  const oldEvent = /events\/(\d+)/.exec(host.url())![1];
  runSql(`DELETE FROM events WHERE id = ${oldEvent}`);

  await expect(card).toBeHidden(ROOM_IS_NOTICED);
  await expect(page.locator("#status")).toHaveText("All 3 uploaded", ROOM_IS_NOTICED);
  await host.goto("/host");
  await expect(host.locator(".storage")).toContainText("0.1 of 200 GB used");
});

test("the photographer reads why their photos wait, and what to do", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "My own upload", viewport: { width: 360, height: 740 } });
  putOnFullPlan(id, "host");
  await host.goto(path);
  await host.locator("#pick").setInputFiles(pngs(2));
  const card = host.locator("#room");
  await expect(card).toContainText("2 photos are waiting. Your Studio plan’s 200 GB is full. Delete an event or photos you don’t need to make room, or wait for an event to expire. Keep this page open, and they carry on once there is room.");
  await expect(card.getByRole("link")).toBeHidden();
  expect(await fitsWidth(host)).toBe(true);
  runSql(`UPDATE events SET photo_bytes = 0 WHERE name = 'Last spring' AND studio_id = (SELECT studio_id FROM events WHERE id = ${id})`);
  await expect(host.locator("#status")).toHaveText("All 2 uploaded", ROOM_IS_NOTICED);
});
