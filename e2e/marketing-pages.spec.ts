import { expect, test } from "./test";
import { BASE_URL, visitFrom } from "./worker";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

test("a kind's own page opens on that kind, and a tab moves the address to another kind's page", async ({ page }) => {
  await page.goto(`${BASE_URL}/birthdays`);
  await expect(page.getByRole("radio", { name: "Birthday" })).toBeChecked();
  await expect(page.locator(".table-name")).toHaveText("Sam turns 30");
  await expect(page.getByRole("button", { name: "Pause" })).toBeHidden();
  await expect(page.locator('[data-say="lede-print"]')).toHaveText("A QR card by the cake, a welcome sign at the door.");
  await expect(page.locator('[data-say="question-0"]')).toHaveText("Can friends who can’t come add photos?");
  await page.getByRole("radio", { name: "Trip" }).tap();
  await expect(page.locator(".table-name")).toHaveText("Lisbon trip");
  await expect(page).toHaveURL(/\/trips$/);
  await expect(page.locator(".hero .lead")).toHaveText("Make a page for your trip and share one link. Everyone adds their photos at full size, with no app to install.");
  await expect(page.locator('[data-say="lede-print"]')).toHaveText("Most trips share the link. A QR card suits a shared house.");
  await expect(page.locator('[data-say="question-0"]')).toHaveText("Our trip lasts a week. Is that one event?");
  await expect(page.locator('[data-say="answer-0"]')).toHaveText("Yes: one link holds the whole trip, and everyone keeps adding photos day after day.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the pricing page shows both plans, side by side on a wide screen and one above the other on a phone, without scripts too", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/pricing`);
  await expect(page.getByRole("heading", { level: 1, name: "Small events are free. Bigger ones pay once." })).toBeVisible();
  const plans = page.locator(".price-plans li");
  await expect(plans).toHaveText([
    /^Free\s*Up to 200 photos\s*Kept for 30 days after the event\. Finding your photos with a selfie is included\.$/,
    /^\$19 once\s*Up to 5,000 photos\s*Kept for 90 days after the event, with every feature\.$/,
  ]);
  const places = async () => {
    const [free, paid] = await Promise.all([plans.first().boundingBox(), plans.last().boundingBox()]);
    return { isBeside: paid!.x >= free!.x + free!.width, isBelow: paid!.y >= free!.y + free!.height };
  };
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(await places()).toEqual({ isBeside: true, isBelow: false });
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 740 });
    expect(await places(), `${width}px`).toEqual({ isBeside: false, isBelow: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px`).toBe(true);
  }
  await context.close();
});

const LOCAL_PRICES = [
  { country: "US", prices: ["Free", "$19 once"], pack: "$54.15 once. That’s $10.83 an event, and you save $40.85." },
  { country: "AU", prices: ["Free", "A$29 once"], pack: "A$82.65 once. That’s A$16.53 an event, and you save A$62.35." },
];

for (const { country, prices, pack } of LOCAL_PRICES) {
  test(`a visitor in ${country} sees that country's prices on the landing page and on a pack`, async ({ page }) => {
    await page.setExtraHTTPHeaders(visitFrom(country));
    await page.goto(BASE_URL);
    await expect(page.locator("section.pricing .plan-price")).toHaveText(prices);
    await expect(page.locator("section.several")).toContainText("save 30% to 50%");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator("section.several").getByRole("link", { name: "For organisers" }).click();
    await expect(page.locator(".quotes .quote:visible")).toHaveText(pack);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
