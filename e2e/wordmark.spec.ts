import { expect, test } from "./test";

test("the not-found page shows the wordmark in a plain top bar and a large heading", async ({ page }) => {
  const res = await page.goto(`/e/${"0".repeat(32)}`);
  expect(res?.status()).toBe(404);
  const band = page.locator("header.band");
  await expect(band.locator(".wordmark")).toHaveText("photoji");
  await expect(band.locator(".photoji")).toHaveCSS("font-weight", "700");
  await expect(band.locator(".photoji")).toHaveCSS("font-size", "24.65px");
  await expect(band).toHaveCSS("border-bottom-width", "0px");
  expect((await band.boundingBox())!.height).toBe(56);
  const label = page.locator(".label");
  await expect(label).toHaveText("Link not working");
  await expect(label).toHaveCSS("text-transform", "none");
  await expect(label).toHaveCSS("font-size", "53.56px");
  await expect(label).toHaveCSS("font-weight", "700");
  expect(await label.evaluate((el) => getComputedStyle(el, "::before").content)).toBe("none");
  const home = page.getByRole("link", { name: "Go to the home page" });
  await expect(home).toHaveCSS("min-height", "58px");
  await expect(home).toHaveCSS("border-top-left-radius", "999px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the privacy and terms pages put the wordmark above a sentence-case page title, on yellow", async ({ page }) => {
  for (const [path, title] of [["/privacy", "Privacy"], ["/terms", "Terms"]] as const) {
    await page.goto(path);
    const wordmark = page.locator("header.band .wordmark");
    await expect(wordmark).toHaveText("photoji");
    await expect(page.locator("header.band")).toHaveCSS("background-color", "rgb(255, 200, 26)");
    await expect(page.locator("header.band .brand")).toHaveCSS("height", "72px");
    const heading = page.getByRole("heading", { level: 1, name: title });
    await expect(heading).toHaveCSS("text-transform", "none");
    await expect(heading).toHaveCSS("font-weight", "700");
    await expect(heading).toHaveCSS("font-size", "44px");
    await expect(page.locator("main h2").first()).toHaveCSS("font-size", "20px");
    await expect(page.locator(".updated")).toHaveCSS("font-size", "13px");
  }
});

test("our name is one word when it is read out or copied, with the loop drawn over its first o", async ({ page }) => {
  for (const path of ["/", "/login", "/offline"]) {
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    const name = page.locator(".photoji").first();
    await expect(name).toHaveText("photoji", { useInnerText: true });
    const { loop, letter } = await name.locator(".loop-o").evaluate((el) => {
      const words = document.createRange();
      words.selectNodeContents(el.lastChild!);
      const middle = ({ left, width }: DOMRect) => left + width / 2;
      return { loop: middle(el.querySelector("path")!.getBoundingClientRect()), letter: middle(words.getBoundingClientRect()) };
    });
    expect(Math.abs(loop - letter), path).toBeLessThan(2);
  }
  await page.goto("/");
  await expect(page.locator(".brand").getByRole("link", { name: "photoji", exact: true })).toBeVisible();
});
