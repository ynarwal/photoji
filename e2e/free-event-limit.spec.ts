import { randomBytes } from "node:crypto";
import { signedInPage } from "./host-event";
import { letGuestsAdd } from "./new-event";
import { expect, test } from "./test";
import { runSql, TODAY } from "./worker";

const RUN = randomBytes(4).toString("hex");
const TITLE = "All 5 of your free events are in use";

function addFreeEvents(email: string, count: number): void {
  for (let n = 1; n <= count; n++) {
    runSql(`INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES ('${email}', 'Party ${n}', date('now'), '${randomBytes(16).toString("hex")}', ${Date.now()}, ${Date.now() + (20 + n) * 86_400_000}, 'free')`);
  }
}

test("a host with 5 free events keeps what they typed, deletes one in a new tab and creates the next", async ({ browser }) => {
  const email = `limit-${RUN}@example.com`;
  addFreeEvents(email, 4);
  const host = await signedInPage(browser, email);
  await host.goto("/host/new");
  await expect(host.getByRole("heading", { name: TITLE })).toHaveCount(0);
  addFreeEvents(email, 1);
  await host.getByLabel("Event name").fill(`Summer fair ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await letGuestsAdd(host);
  await host.getByRole("button", { name: "Create event" }).click();

  await expect(host.getByRole("alert")).toContainText(TITLE);
  await expect(host.getByLabel("Event name")).toHaveValue(`Summer fair ${RUN}`);
  await expect(host.getByLabel("Date")).toHaveValue(TODAY);
  const guestUploads = host.getByRole("switch", { name: "Let guests add photos" });
  await expect(guestUploads).toBeVisible();
  await expect(guestUploads).toBeChecked();
  expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const link of await host.getByRole("alert").getByRole("link").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  const opened = host.waitForEvent("popup");
  await host.getByRole("link", { name: "Delete Party 4, in its settings" }).click();
  const settings = await opened;
  await settings.getByRole("button", { name: "Delete event" }).click();
  await settings.getByLabel("Type Party 4 to delete it").fill("Party 4");
  await settings.getByRole("button", { name: "Delete event and photos" }).click();
  await expect(settings).toHaveURL(/\/host(\?|$)/);
  await settings.close();

  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  await expect(host.getByRole("heading", { name: `Summer fair ${RUN}` })).toBeVisible();
  await host.goto("/host/new");
  await expect(host.getByLabel("Event name")).toHaveValue("");
  await host.context().close();
});

test("a name sent back at the limit is still there after leaving the page", async ({ browser }) => {
  const email = `limit-name-${RUN}@example.com`;
  addFreeEvents(email, 5);
  const host = await signedInPage(browser, email);
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill("Winter fair");
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host.getByRole("alert")).toContainText(TITLE);

  await host.goto("/host");
  await host.getByRole("link", { name: "New event" }).click();
  await expect(host).toHaveURL(/\/host\/new$/);
  await expect(host.getByLabel("Event name")).toHaveValue("Winter fair");
  await expect(host.getByRole("heading", { name: TITLE })).toBeVisible();
  await host.context().close();
});

test("a host with 5 free events and a prepaid one creates a paid event with it", async ({ browser }) => {
  const email = `limit-prepaid-${RUN}@example.com`;
  addFreeEvents(email, 5);
  runSql(`INSERT INTO pack_credits (stripe_session_id, number, buyer_email, plan, created_at) VALUES ('cs_limit_${RUN}', 1, '${email}', 'paid', ${Date.now()})`);
  const host = await signedInPage(browser, email);
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill("Gala");
  await host.getByLabel("Date").fill(TODAY);
  await host.getByLabel("Event name").press("Enter");
  await expect(host.getByRole("alert")).toContainText(TITLE);
  await host.getByRole("button", { name: "Create with your last prepaid event" }).click();
  await expect(host.locator("#payment-done")).toContainText("You used a prepaid event.");
  await expect(host.getByRole("heading", { name: "Paid plan" })).toBeVisible();
  await host.context().close();
});
