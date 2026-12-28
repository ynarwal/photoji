import { expect, test, type Locator, type Page } from "./test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

async function openOriginals(page: Page): Promise<Locator> {
  await page.goto("/");
  const section = page.locator("section.originals");
  await section.locator(".tray").scrollIntoViewIfNeeded();
  await expect(section).toHaveAttribute("data-scripted");
  return section;
}

test("the glass opens on the detail, follows a finger and moves with the arrow keys", async ({ page }) => {
  const section = await openOriginals(page);
  const glass = section.getByRole("application", { name: /^A dog in a bow tie\..*Use the arrow keys to look closer\.$/ });
  const lens = section.locator(".lens");
  const middle = async () => {
    const box = (await lens.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await expect(lens).toBeVisible();
  await expect.poll(async () => (await section.locator(".lens img").boundingBox())!.width).toBeGreaterThan(1000);
  const frame = (await glass.boundingBox())!;
  await glass.tap({ position: { x: frame.width * 0.7, y: frame.height * 0.6 } });
  const tapped = await middle();
  expect(tapped.x).toBeCloseTo(frame.x + frame.width * 0.7, 0);
  expect(tapped.y).toBeCloseTo(frame.y + frame.height * 0.6, 0);
  await glass.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => (await middle()).x).toBeLessThan(tapped.x - 5);
});

test("changing the kind of event changes the photo under the glass", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "Trip" }).check();
  const section = page.locator("section.originals");
  await section.locator(".tray").scrollIntoViewIfNeeded();
  await expect(section.getByRole("application", { name: /yellow tram/ })).toBeVisible();
  await expect(section.locator(".lens img")).toHaveAttribute("src", /\/e\/demo\/trip\/photos\//);
});

test("the magnifying glass shows when the keyboard is on it", async ({ page }) => {
  const section = await openOriginals(page);
  const glass = section.getByRole("application");
  await expect(glass).toBeVisible();
  await page.keyboard.press("Tab");
  await glass.focus();
  const ring = await glass.evaluate((el) => {
    const { outlineStyle, outlineWidth, content } = getComputedStyle(el, "::after");
    return { outlineStyle, outlineWidth, isDrawn: content !== "none" };
  });
  expect(ring).toEqual({ outlineStyle: "solid", outlineWidth: "3px", isDrawn: true });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the whole photo shows, with no control that would do nothing", async ({ page }) => {
    await page.goto("/");
    const originals = page.locator("section.originals");
    await expect(originals.getByRole("img", { name: /^A dog in a bow tie/ })).toBeVisible();
    await expect(originals.locator(".lens")).toBeHidden();
  });
});
