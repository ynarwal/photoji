import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { standInFaceWorker } from "./face-stand-in";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";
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

// The landing page is long, so each section is its own shot: a copy change moves only its own image.
const LANDING_SECTIONS = { hero: ".landing .hero", how: "section.how", pricing: "section.pricing", footer: "body > footer" };
// A shot of a section taller than the screen briefly shrinks the page's layout, which moves the
// scroll and lands the masks off their photos. A screen this tall fits every section whole.
const LANDING_VIEWPORT = { width: VIEWPORT.width, height: 2200 };

async function shotLandingSections(page: Page, scheme: string) {
  // The sticky bar appears once the hero scrolls away and would cover the lower sections.
  await page.addStyleTag({ content: ".sticky-bar { display: none !important; }" });
  for (const [name, selector] of Object.entries(LANDING_SECTIONS)) {
    const section = page.locator(selector);
    const height = (await section.boundingBox())?.height ?? 0;
    expect(height, `${name} must fit the screen to be shot steadily`).toBeLessThanOrEqual(LANDING_VIEWPORT.height);
    await expect(section).toHaveScreenshot(`landing-${name}-${scheme}.png`, {
      animations: "disabled",
      mask: DYNAMIC.map((masked) => page.locator(masked)),
      maxDiffPixelRatio: 0.002,
    });
  }
}

for (const scheme of ["light", "dark"] as const) {
  test(`key pages match their snapshots in ${scheme} mode`, async ({ browser }) => {
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const sql = `INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'snap-${scheme}-${RUN}@example.com', ${Date.now() + 3600_000})`;
    runSql(sql);
    const context = await browser.newContext({ viewport: VIEWPORT, colorScheme: scheme });

    const anon = await context.newPage();
    // Sections fade in on scroll; with reduced motion they are shown at once and never mid-fade.
    await anon.emulateMedia({ reducedMotion: "reduce" });
    await anon.setViewportSize(LANDING_VIEWPORT);
    await anon.goto("/");
    await shotLandingSections(anon, scheme);
    await anon.setViewportSize(VIEWPORT);
    await anon.emulateMedia({ reducedMotion: null });
    await anon.goto("/login");
    await shot(anon, "login", scheme);

    await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
    const host = await context.newPage();
    await host.goto("/host/new");
    await shot(host, "host-new", scheme);
    await host.getByLabel("Event name").fill("Snapshot party");
    await host.getByLabel("Date").fill(TODAY);
    await host.getByLabel("Let guests add photos").check();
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
