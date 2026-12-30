import { createHash, randomBytes } from "node:crypto";
import { letGuestsAdd } from "./new-event";
import { expect, test, type Browser } from "./test";
import { BASE_URL, runSql } from "./worker";

const RUN = randomBytes(3).toString("hex");

async function hostWithEvent(browser: Browser, label: string) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'kit-${label}-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const host = await context.newPage();
  const name = `Kit ${label} ${RUN}`;
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(name);
  await host.getByLabel("Date").fill("2027-01-15");
  await letGuestsAdd(host);
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);
  const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
  const [typedLink = ""] = link.split("#");
  return { host, name, link: typedLink };
}

test("host prints a table tent with an upside-down back and a Letter welcome sign with the full link", async ({ browser }) => {
  const { host, name, link } = await hostWithEvent(browser, "print");
  await host.getByRole("link", { name: "Print kit" }).click();
  await expect(host.locator(".appbar h1")).toHaveText("Print kit");

  await host.getByRole("link", { name: "Table tent" }).click();
  await expect(host.locator(".sheet .face")).toHaveCount(2);
  await expect(host.locator(".sheet .face").first()).toHaveClass(/flip/);
  await expect(host.locator(".sheet .face").last()).not.toHaveClass(/flip/);
  await expect(host.locator(".sheet .face").last().locator("h2")).toHaveText(name);
  await expect(host.locator(".sheet .face").last().locator(".url")).toContainText(link.replace(/^https?:\/\//, ""));

  await host.getByRole("link", { name: "Welcome sign" }).click();
  await host.getByRole("link", { name: "US Letter" }).click();
  await expect(host).toHaveURL(/layout=a4&paper=letter/);
  const box = await host.locator(".sheet").boundingBox();
  expect(box!.width / box!.height).toBeCloseTo(8.5 / 11, 1);
  await expect(host.locator(".sheet .band")).toHaveText("Share your photos");
  await expect(host.locator(".sheet .how")).toHaveText("Scan to add your photos, no app needed");
  await expect(host.locator(".sheet .url")).toContainText(link.replace(/^https?:\/\//, ""));
});

test("host edits the instruction line and sees it on the table tent", async ({ browser }) => {
  const { host } = await hostWithEvent(browser, "line");
  await host.getByRole("link", { name: "Print kit" }).click();
  await host.getByRole("link", { name: "Table tent" }).click();
  const field = host.getByLabel("Line telling guests what to do");
  await expect(field).toHaveValue("Scan to add your photos, no app needed");
  await expect(field).toHaveAttribute("maxlength", "60");

  await field.fill("Share your photos of Maya and Theo");
  await host.getByRole("button", { name: "Save" }).click();
  await expect(host).toHaveURL(/layout=tent/);
  await expect(host.locator(".sheet .how")).toHaveCount(2);
  await expect(host.locator(".sheet .how").last()).toHaveText("Share your photos of Maya and Theo");

  await host.reload();
  await expect(host.getByLabel("Line telling guests what to do")).toHaveValue("Share your photos of Maya and Theo");
});
