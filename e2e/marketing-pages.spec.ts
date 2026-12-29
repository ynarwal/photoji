import { expect, test } from "./test";
import { BASE_URL, visitFrom } from "./worker";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

test("the pricing page shows both plans, side by side on a wide screen and one above the other on a phone, without scripts too", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/pricing`);
  await expect(page.getByRole("heading", { level: 1, name: "One event. One price." })).toBeVisible();
  const plans = page.locator(".plan");
  await expect(plans).toHaveText([
    /^Free\s*Up to 200 photos, kept for 30 days after the event\. Selfie search and your brand included\.\s*Start free$/,
    /^\$19\s*Up to 5,000 photos, kept for 90 days after the event, with every feature\. Full refund within 14 days\.\s*Create an event$/,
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
  { country: "US", prices: ["Free", "$19"], pack: "$54.15 once. That’s $10.83 an event, and you save $40.85." },
  { country: "AU", prices: ["Free", "A$29"], pack: "A$82.65 once. That’s A$16.53 an event, and you save A$62.35." },
];

for (const { country, prices, pack } of LOCAL_PRICES) {
  test(`a visitor in ${country} sees that country's prices on the home page and on a pack`, async ({ page }) => {
    await page.setExtraHTTPHeaders(visitFrom(country));
    await page.goto(BASE_URL);
    await expect(page.locator("section.price .plan-price")).toHaveText(prices);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator("body > footer").getByRole("link", { name: "For organisers" }).click();
    await expect(page.locator(".quotes .quote:visible")).toHaveText(pack);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
