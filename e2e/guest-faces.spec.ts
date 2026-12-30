import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { joinAs } from "./join";
import { goToHostPage } from "./host-pages";
import { letGuestsAdd } from "./new-event";
import { BASE_URL, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const HOST_SWITCH = "Let guests find photos they’re in";

test.use({ viewport: { width: 360, height: 740 } });

async function saved(page: Page, act: () => Promise<void>): Promise<void> {
  const answer = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/faces") && response.request().method() === "POST");
  await act();
  expect((await answer).ok()).toBe(true);
}

test("guests opt in to photos I'm in only while the host leaves it on", async ({ browser, page }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'faces-${RUN}@example.com', ${Date.now() + 3600_000})`;
  runSql(sql);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Faces party ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await letGuestsAdd(host);
  await host.getByRole("button", { name: "Create event" }).click();
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const path = new URL(link).pathname;

  await goToHostPage(host, "More options");
  const row = host.getByRole("button", { name: /^Let guests find photos/ });
  await expect(row).toContainText("On");
  await row.click();
  await host.getByRole("switch", { name: HOST_SWITCH }).uncheck();
  await expect(host.getByRole("switch", { name: HOST_SWITCH })).not.toBeChecked();
  await expect(row).toContainText("Off");
  await host.keyboard.press("Escape");

  await page.goto(path);
  await joinAs(page, "Cleo");
  await page.locator("#me").click();
  await expect(page.locator("#optin-switch")).toHaveCount(0);
  await page.locator("#me-close").click();

  await row.click();
  await host.getByRole("switch", { name: HOST_SWITCH }).check();
  await expect(host.getByRole("switch", { name: HOST_SWITCH })).toBeChecked();
  await expect(row).toContainText("On");
  await host.keyboard.press("Escape");

  await page.goto(path);
  await page.locator("#me").click();
  const guestSwitch = page.getByRole("switch", { name: /Find photos I’m in/ });
  await expect(page.getByText("Your face will be matched in this event’s photos")).toBeVisible();
  await expect(guestSwitch).not.toBeChecked();
  await saved(page, () => guestSwitch.check());
  await expect(page.locator("#optin-status")).toHaveText("");

  await page.reload();
  await page.locator("#me").click();
  await expect(guestSwitch).toBeChecked();
  await saved(page, () => guestSwitch.uncheck());

  await page.reload();
  await page.locator("#me").click();
  await expect(guestSwitch).not.toBeChecked();
});
