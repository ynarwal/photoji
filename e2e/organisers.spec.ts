import { expect, test } from "./test";

test.use({ viewport: { width: 360, height: 740 } });

test("the pack picker changes the price, and the choice is kept when a visitor goes to sign in", async ({ page }) => {
  await page.goto("/organisers");
  await expect(page.getByRole("heading", { name: /Where are my photos/, level: 1 })).toBeVisible();
  const packs = page.locator("section.packs");
  const count = packs.locator(".stepper output");
  await packs.scrollIntoViewIfNeeded();
  await packs.getByRole("button", { name: "30% off from 3" }).click();
  await expect(count).toHaveText("3");
  await expect(packs.getByText("$39.90", { exact: true })).toBeVisible();
  await packs.getByRole("button", { name: "50% off from 20" }).click();
  await expect(count).toHaveText("20");
  await packs.getByRole("button", { name: "Buy 20 events" }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  expect(new URL(page.url()).searchParams.get("next")).toBe("/host/packs?events=20");
  await expect(page.getByText("keep what you picked")).toBeVisible();
});

test("trying a look changes the name, the line across the top and the button", async ({ page }) => {
  await page.goto("/organisers");
  const company = page.locator("section.company");
  const phone = company.locator(".company-phone");
  await expect(phone).toContainText("Harbour Hall", { useInnerText: true });
  await expect(phone).not.toContainText("Field Day", { useInnerText: true });
  await company.getByRole("radio", { name: "Field Day" }).check();
  await expect(phone).toContainText("Field Day", { useInnerText: true });
  await expect(phone).not.toContainText("Harbour Hall", { useInnerText: true });
  for (const part of [".line", ".key"]) await expect(phone.locator(part)).toHaveCSS("background-color", "rgb(47, 107, 47)");
  await expect(company.getByRole("link", { name: "Ask about a company site" })).toHaveAttribute("href", /^mailto:[^?]+\?subject=/);
});

test("each phone's window shows a loop round the person it found", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/organisers");
  const phones = page.locator(".held");
  await expect(phones).toHaveCount(5);
  const loops = page.locator(".scene .loop path");
  for (const [i, phone] of (await phones.all()).entries()) {
    const [window, words, loop] = [await phone.boundingBox(), await phone.locator("div").boundingBox(), await loops.nth(i).boundingBox()];
    expect(loop!.x, `phone ${i}`).toBeGreaterThan(window!.x);
    expect(loop!.x + loop!.width, `phone ${i}`).toBeLessThan(window!.x + window!.width);
    expect(loop!.y, `phone ${i}`).toBeGreaterThan(words!.y + words!.height);
    expect(loop!.y + loop!.height, `phone ${i}`).toBeLessThan(window!.y + window!.height);
  }
});

test("the link to company sites goes to them", async ({ page }) => {
  await page.goto("/organisers");
  await page.getByRole("link", { name: "Need that? See company sites" }).click();
  await expect(page.getByRole("heading", { name: "More than one of you?" })).toBeInViewport();
});

test("the page fits every screen width", async ({ page }) => {
  for (const [width, height] of [[320, 640], [360, 740], [740, 360], [768, 1024], [1280, 800], [1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/organisers");
    for (const name of ["org-top", "photographer", "privacy", "permission", "company", "packs", "start"]) {
      await page.locator(`section.${name}`).scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}px`).toBe(true);
    }
  }
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("the crowd is found, a look can be tried and a pack picked", async ({ page }) => {
    await page.goto("/organisers");
    await expect(page.locator(".scene .loop path").first()).toHaveCSS("stroke-dashoffset", "0px");
    await page.getByRole("radio", { name: "Northside Events" }).check();
    await expect(page.locator(".company-phone")).toContainText("Northside Events", { useInnerText: true });
    await page.getByRole("radio", { name: "10 events, 45% off" }).check();
    await page.getByRole("button", { name: "Buy 10 events" }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe("/host/packs?events=10");
  });
});
