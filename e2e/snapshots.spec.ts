import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { standInFaceWorker } from "./face-stand-in";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";
import { letGuestsAdd } from "./new-event";
import { saveBrand } from "./save-brand";
import { BASE_URL, distinct, runSql, TODAY, TODAY_IN_WORDS } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const DYNAMIC = ["time", ".when", ".link", ".qr", ".slideshow-qr", ".slideshow-url", "img", ".who", ".kept"];

test.use({ viewport: VIEWPORT });

const PICTURED_DATE = "Fri 15 Jan 2027";

// The event is dated today so the guest can add photos, but the pictures show the same date every day.
async function showPicturedDate(page: Page) {
  await expect(page.locator("body")).toContainText(TODAY_IN_WORDS);
  await page.evaluate(([today, pictured]) => {
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const words = texts.currentNode.textContent!;
      if (words.includes(today!)) texts.currentNode.textContent = words.replace(today!, pictured!);
    }
  }, [TODAY_IN_WORDS, PICTURED_DATE]);
}

function shot(page: Page, name: string, scheme: string, masked = DYNAMIC) {
  return expect(page).toHaveScreenshot(`${name}-${scheme}.png`, {
    fullPage: true,
    animations: "disabled",
    mask: masked.map((selector) => page.locator(selector)),
    maxDiffPixelRatio: 0.002,
  });
}

// The home page is long, so each section is its own shot: a copy change moves only its own image.
const HOME_SECTIONS = { sheet: "section.sheet", gallery: "section.gallery", promise: "section.promise", price: "section.price", closing: "section.closing", footer: "body > footer" };
const HOME_SCREENS = { phone: VIEWPORT, laptop: { width: 1440, height: 900 } };
const TALLEST_SECTION = 1400;

async function shotHomeSection(page: Page, name: string, selector: string) {
  const section = page.locator(selector);
  await section.scrollIntoViewIfNeeded();
  await page.waitForLoadState("networkidle");
  await expect.poll(() => section.locator("img").evaluateAll((images) => images.every((image) => (image as HTMLImageElement).complete))).toBe(true);
  await expect(section).toHaveScreenshot(`home-${name}.png`, { animations: "disabled", maxDiffPixelRatio: 0.002 });
}

for (const [size, screen] of Object.entries(HOME_SCREENS)) {
  test(`the home page matches its snapshots on a ${size}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(screen);
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await shotHomeSection(page, `hero-${size}`, "section.hero");
    await page.setViewportSize({ width: screen.width, height: TALLEST_SECTION });
    for (const [name, selector] of Object.entries(HOME_SECTIONS)) {
      expect((await page.locator(selector).boundingBox())!.height, name).toBeLessThanOrEqual(TALLEST_SECTION);
      await shotHomeSection(page, `${name}-${size}`, selector);
    }
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`key pages match their snapshots in ${scheme} mode`, async ({ browser }) => {
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'snap-${scheme}-${RUN}@example.com', ${Date.now() + 3600_000})`;
    runSql(sql);
    const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: scheme });

    const anon = await context.newPage();
    await anon.goto("/login");
    await shot(anon, "login", scheme);

    await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
    const host = await context.newPage();
    await host.goto("/host/new");
    await shot(host, "host-new", scheme);
    await host.getByLabel("Event name").fill("Snapshot party");
    await host.getByLabel("Date").fill(TODAY);
    await letGuestsAdd(host);
    await host.getByRole("button", { name: "Create event" }).click();
    const link = await host.locator("section.event .copy").evaluate((el) => (el as HTMLElement).dataset.link!);
    await showPicturedDate(host);
    await shot(host, "host-event", scheme);
    await host.goto("/host");
    await showPicturedDate(host);
    await shot(host, "host-events", scheme);

    const guestContext = await browser.newContext({ viewport: VIEWPORT, colorScheme: scheme });
    const guest = await guestContext.newPage();
    await guest.goto(new URL(link).pathname);
    await joinAs(guest, "Cleo");
    await guest.getByRole("button", { name: "Add photos" }).waitFor();
    await showPicturedDate(guest);
    await shot(guest, "guest-empty", scheme);

    await guest.locator("#pick").setInputFiles([
      { name: "a.png", mimeType: "image/png", buffer: distinct(PNG) },
      { name: "b.png", mimeType: "image/png", buffer: distinct(PNG) },
    ]);
    await expect(guest.locator("button.open")).toHaveCount(2);
    await expect(guest.locator("#status")).toHaveText("All 2 uploaded");
    await guest.reload();
    await expect(guest.locator("button.open")).toHaveCount(2);
    await showPicturedDate(guest);
    await shot(guest, "guest-photos", scheme);

    await guest.locator("button.open").first().click();
    await guest.locator("#comments-btn").click();
    await guest.getByLabel("Add a comment").fill("Lovely day");
    await guest.getByRole("button", { name: "Post" }).click();
    await expect(guest.locator("#comments p")).toHaveCount(1);
    await expect(guest.locator("#viewer")).toBeVisible();
    await shot(guest, "viewer", scheme, DYNAMIC.filter((selector) => selector !== "img"));
  });

  test(`a photographer's guest page matches its snapshots in ${scheme} mode`, async ({ browser }) => {
    const settings = "just_me = 1, faces_enabled = 1, booking_name = 'Vera Lind Photography', booking_shown = 1";
    const { host, path } = await hostEvent(browser, { name: "Lina and Omar", photos: 7, settings });
    const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: scheme });
    const guest = await context.newPage();
    await guest.goto(path);
    await expect(guest.getByRole("heading", { name: "Find your photos" })).toBeVisible();
    await showPicturedDate(guest);
    await shot(guest, "photos-first", scheme);

    const ids = await guest.locator("#grid button.open").evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute("data-id") ?? ""));
    await standInFaceWorker(context, ids.slice(0, 5));
    const chooser = guest.waitForEvent("filechooser");
    await guest.locator("#found-begin").click();
    await (await chooser).setFiles({ name: "selfie.png", mimeType: "image/png", buffer: PNG });
    await expect(guest.locator("#found-title")).toHaveText("You’re in 5 photos");
    await expect(guest.locator("#selfie-sheet")).toBeHidden();
    await shot(guest, "photos-found", scheme);

    await saveBrand(host, { name: "Vera Lind Photography", colour: "#0b6e4f", website: "veralind.example", hasLogo: true });
    const nextGuest = await (await browser.newContext({ viewport: VIEWPORT, colorScheme: scheme })).newPage();
    await nextGuest.goto(path);
    await expect(nextGuest.getByRole("heading", { name: "Find your photos" })).toBeVisible();
    await showPicturedDate(nextGuest);
    await shot(nextGuest, "photos-first-branded", scheme, DYNAMIC.filter((selector) => selector !== "img"));
  });
}
