import { contrastRatio } from "../src/core/theme";
import { LOGO_BOX, LOGO_MAX_BYTES } from "../src/features/brand/logo";
import { hostEvent } from "./host-event";
import { saveBrand, seeThroughLogo } from "./save-brand";
import { expect, test, type Locator } from "./test";

const STUDIO = "Vera Lind Photography";
const PHONE = { width: 360, height: 740 };
const PALE = "#ffe45c";

test.use({ viewport: PHONE });

async function coloursOf(button: Locator): Promise<{ fill: string; text: string }> {
  const [fill, text] = await button.evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.backgroundColor, style.color].map((rgb) => `#${(rgb.match(/\d+/g) ?? []).slice(0, 3).map((part) => Number(part).toString(16).padStart(2, "0")).join("")}`);
  });
  return { fill: fill ?? "", text: text ?? "" };
}

test("a photographer sets up a brand once, and a guest sees it", async ({ browser, page }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Branded", photos: 2, settings: "just_me = 1, faces_enabled = 1" });
  await host.goto(`/host/events/${id}/guest-page`);
  await host.getByRole("link", { name: "Your brand" }).click();
  await host.getByLabel("Business name").fill(STUDIO);
  await host.getByLabel("Website (optional)").fill("veralind.com");
  await host.getByLabel("Logo (optional)").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: await seeThroughLogo(host) });
  const preview = host.getByRole("img", { name: "Your gallery, on a light screen" });
  await expect(preview.locator(".top img")).toBeVisible();
  await expect(preview).toContainText(STUDIO);
  await expect(preview).toContainText("veralind.com");
  const upload = host.waitForRequest((request) => request.method() === "POST");
  await host.getByRole("button", { name: "Save" }).click();
  expect((await upload).headers()["content-type"]).toContain("multipart/form-data");
  await expect(host.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await host.getByRole("link", { name: "Back to the event" }).click();
  await expect(host.getByRole("link", { name: "Your brand" })).toContainText(`${STUDIO}, on all your events.`);

  const logoResponse = page.waitForResponse((response) => response.url().includes("/brand-logos/"));
  await page.goto(path);
  const logo = page.locator("#book .from img");
  await expect(logo).toBeVisible();
  const size = await logo.evaluate((image: HTMLImageElement) => ({ width: image.naturalWidth, height: image.naturalHeight, shown: image.getBoundingClientRect().height }));
  expect(size.width).toBeGreaterThan(size.height);
  expect(size.width).toBeLessThanOrEqual(LOGO_BOX.width);
  expect(size.shown).toBeLessThanOrEqual(40);
  expect((await (await logoResponse).body()).length).toBeLessThanOrEqual(LOGO_MAX_BYTES);
  await expect(page.locator("#book")).toContainText(`Photos from ${STUDIO}`);
  expect((await page.locator("#book").boundingBox())!.y).toBeLessThan((await page.locator("#top").boundingBox())!.y);
  await expect(page.getByRole("link", { name: "veralind.com" })).toHaveAttribute("rel", "noopener noreferrer nofollow");
  await expect(page.getByRole("heading", { name: "Find your photos" })).toBeVisible();
});

test("a colour that is hard to read is shown in a readable shade, and the photographer is told", async ({ browser }) => {
  const { host, path } = await hostEvent(browser, { name: "Pale", photos: 2, settings: "just_me = 1, faces_enabled = 1" });
  await host.goto("/host/brand");
  await host.getByLabel("Colour (optional)").fill(PALE);
  await expect(host.locator("#colour-note")).toHaveText("On light screens guests see a darker shade of it, so it stays easy to read.");
  await host.getByRole("button", { name: "Use no colour" }).click();
  await expect(host.locator("#colour-note")).toBeEmpty();
  await saveBrand(host, { name: STUDIO, colour: PALE });
  for (const colorScheme of ["light", "dark"] as const) {
    const context = await browser.newContext({ viewport: PHONE, colorScheme });
    const guest = await context.newPage();
    await guest.goto(path);
    const { fill, text } = await coloursOf(guest.locator("#found-begin"));
    expect(contrastRatio(fill, text), colorScheme).toBeGreaterThanOrEqual(4.5);
    expect(fill === PALE, `${colorScheme} shows the picked colour itself`).toBe(colorScheme === "dark");
    await context.close();
  }
});

test("a file that isn't a picture is refused beside the logo, and the rest is kept", async ({ browser }) => {
  const { host } = await hostEvent(browser, { name: "Refused" });
  await host.goto("/host/brand");
  await host.getByLabel("Business name").fill(STUDIO);
  await host.getByLabel("Logo (optional)").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>") });
  await expect(host.locator("#logo-error")).toHaveText("Use a PNG, JPEG or WebP picture.");
  await expect(host.locator("#logo-now")).toBeHidden();
  await host.getByLabel("Website (optional)").fill("http://veralind.com");
  await host.getByRole("button", { name: "Save" }).click();
  await expect(host.locator("#website-error")).toContainText("change that to https");
  await expect(host.getByLabel("Website (optional)")).toBeFocused();
  await expect(host.getByLabel("Business name")).toHaveValue(STUDIO);
});

test("a long business name without a logo stays on every printed piece, with the event's name", async ({ browser }) => {
  const long = "The Extraordinarily Long Family Name & Daughters Photography";
  const { host, id } = await hostEvent(browser, { name: "Alexandra and Christopher at the Old Observatory" });
  await saveBrand(host, { name: long });
  for (const layout of ["a6", "tent", "a4"]) {
    await host.goto(`/host/events/${id}/cards?layout=${layout}`);
    const sheet = await host.locator(".sheet").boundingBox();
    for (const words of [host.locator(".sheet .brand-name").last(), host.locator(".sheet .face h2").last(), host.locator(".sheet .url").last()]) {
      const box = await words.boundingBox();
      if (!sheet || !box) throw new Error(`Something is missing from ${layout}`);
      expect(box.width, layout).toBeGreaterThan(sheet.width / 5);
      expect(box.x, layout).toBeGreaterThanOrEqual(sheet.x);
      expect(box.x + box.width, layout).toBeLessThanOrEqual(sheet.x + sheet.width);
      expect(box.y + box.height, layout).toBeLessThanOrEqual(sheet.y + sheet.height);
    }
  }
});
