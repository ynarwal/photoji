import { expect, test } from "./test";

test.use({ viewport: { width: 360, height: 740 } });

test("a new pack is all ready to use, a tap uses an event, another puts it back, and the count follows", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("section.several");
  const cards = section.locator(".event-card:visible");
  const left = section.getByRole("status");
  await section.locator(".pack-fan").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(cards).toHaveCount(5);
  await expect(left).toHaveText("5 events, ready to use");
  const launch = section.getByRole("button", { name: /Launch/ });
  await expect(launch).toBeEnabled();
  await launch.click({ position: { x: 15, y: 60 } });
  await expect(launch).toHaveAttribute("aria-pressed", "true");
  await expect(launch).toContainText("Used");
  await expect(left).toHaveText("4 of 5 left to use");
  await launch.press("Enter");
  await expect(launch).toHaveAttribute("aria-pressed", "false");
  await expect(left).toHaveText("5 events, ready to use");
  const lefts = await cards.evaluateAll((all) => all.map((card) => card.getBoundingClientRect().left));
  for (const [i, start] of lefts.slice(1).entries()) expect(start - lefts[i]!, `card ${i + 1} shows enough to tap`).toBeGreaterThanOrEqual(44);
  await section.getByRole("link", { name: "For organisers" }).click();
  await expect(page).toHaveURL(/\/organisers$/);
});

test("the pack offer fits a 320px phone and a computer", async ({ page }) => {
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/");
    await page.locator("section.several").scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px`).toBe(true);
  }
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });

  test("the pack is dealt", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".event-card:visible")).toHaveCount(5);
  });
});
