import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { BASE_URL, runSql } from "./worker";

test.use({ viewport: { width: 360, height: 740 } });

const fitsTheWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("the sign-in pop-up shows an error, then Check your email, on the same URL", async ({ page }) => {
  let reply = { status: 502, json: { ok: false, message: "We couldn’t send the email. Please try again." } };
  await page.route("**/login", (route) => (route.request().method() === "POST" ? route.fulfill(reply) : route.continue()));
  await page.goto("/");
  const url = page.url();
  await page.locator(".hero").getByRole("link", { name: "Create an event" }).click();
  const sheet = page.getByRole("dialog", { name: "Create your event" });
  await sheet.getByLabel("Email", { exact: true }).fill("host@example.com");
  await sheet.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(sheet.getByRole("alert")).toContainText("couldn’t send");
  reply = { status: 200, json: { ok: true, message: "We sent you a sign-in link." } };
  await sheet.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(sheet.getByRole("heading", { name: "Check your email" })).toBeVisible();
  expect(page.url()).toBe(url);
});

for (const [index, name] of ["Create an event", "Start free", "Create an event", "Create an event"].entries()) {
  test(`main button ${index + 1} on the home page, “${name}”, opens the sign-in pop-up`, async ({ page }) => {
    await page.goto("/");
    const button = page.locator("main a.cta").nth(index);
    await expect(button).toHaveText(name);
    await button.click();
    await expect(page.getByRole("dialog", { name: "Create your event" })).toBeVisible();
    await expect(page).not.toHaveURL(/\/login/);
  });
}

test("a returning host can tap Sign in", async ({ page }) => {
  await page.goto("/");
  await page.locator(".brand").getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("dialog", { name: "Sign in" })).toBeVisible();
  await expect(page).not.toHaveURL(/\/login/);
});

for (const [width, height] of [[320, 568], [360, 740], [768, 1024], [1366, 700], [1440, 900], [1920, 1080]] as const) {
  test(`the first screen shows the headline, the pitch, the button and some of the crowd at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const hero = page.locator(".hero");
    for (const part of [hero.getByRole("heading", { level: 1 }), hero.locator(".pitch p").first(), hero.getByRole("link", { name: "Create an event" })]) {
      await expect(part).toBeInViewport({ ratio: 1 });
    }
    const crowdTop = (await hero.locator(".crowd").boundingBox())!.y;
    expect(height - crowdTop).toBeGreaterThan(height >= 700 ? 100 : 0);
  });
}

test("the page fits every width without scrolling sideways, and no words are cut off", async ({ page }) => {
  for (const width of [320, 360, 390, 600, 761, 900, 1001, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    expect(await fitsTheWidth(page), `${width}px`).toBe(true);
    const cutOff = await page.locator(".landing :is(h1, h2, h3, a)").evaluateAll((parts) =>
      parts.filter((part) => part.checkVisibility()).filter((part) => {
        const words = document.createRange();
        words.selectNodeContents(part);
        const { left, right } = words.getBoundingClientRect();
        return left < 0 || right > innerWidth;
      }).map((part) => part.textContent));
    expect(cutOff, `${width}px`).toEqual([]);
  }
});

const undrawn = (page: Page) =>
  page.locator(".frames .loop path").evaluateAll((loops) => loops.map((loop) => parseFloat(getComputedStyle(loop).strokeDashoffset)).filter((left) => left !== 0).length);

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the nine loops wait for the contact sheet to come into view, then draw themselves", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".frames.looking")).toHaveCount(1);
    expect(await undrawn(page)).toBe(9);
    await page.locator(".frames").scrollIntoViewIfNeeded();
    await expect.poll(() => undrawn(page)).toBe(0);
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the loops are drawn from the start", async ({ page }) => {
    await page.goto("/");
    expect(await undrawn(page)).toBe(0);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the page is finished: the crowd is there and every loop is drawn", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "There you are." })).toBeVisible();
    await expect(page.locator(".frames.looking")).toHaveCount(0);
    await expect(page.locator(".loop")).toHaveCount(12);
    const crowd = page.locator(".hero .crowd img");
    await expect.poll(() => crowd.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(2000);
    await page.locator(".hero").getByRole("link", { name: "Create an event" }).click();
    await expect(page).toHaveURL(/\/login\?next=\/host\/new$/);
  });
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a device in ${colorScheme} mode`, () => {
    test.use({ colorScheme });

    test(`our own pages stay yellow, white and black in ${colorScheme} mode`, async ({ page }) => {
      await page.goto("/");
      await expect(page.locator(".hero")).toHaveCSS("background-color", "rgb(255, 200, 26)");
      await expect(page.locator("section.gallery")).toHaveCSS("background-color", "rgb(255, 255, 255)");
      await expect(page.locator("section.sheet")).toHaveCSS("background-color", "rgb(13, 13, 12)");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("color", "rgb(20, 19, 16)");
      await page.goto("/privacy");
      await expect(page.locator("header.band")).toHaveCSS("background-color", "rgb(255, 200, 26)");
      await page.goto("/login");
      await expect(page.locator("body")).toHaveCSS("background-color", colorScheme === "dark" ? "rgb(15, 15, 15)" : "rgb(248, 248, 248)");
    });
  });
}

test("the keyboard goes through the page in the order it is read, and always shows where it is", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const visited: string[] = [];
  for (let i = 0; i < 18; i++) {
    await page.keyboard.press("Tab");
    const { name, outline } = await page.evaluate(() => {
      const focused = document.activeElement!;
      return { name: focused.textContent!.trim(), outline: parseFloat(getComputedStyle(focused).outlineWidth) };
    });
    visited.push(name);
    expect(outline, name).toBeGreaterThanOrEqual(2);
  }
  expect(visited).toEqual([
    "photoji", "How it works", "Pricing", "Sign in", "Create an event", "What we store, and what we can’t see", "See what’s included", "Start free", "Create an event", "Create an event",
    "photoji", "Pricing", "For organisers", "Sample event", "Feedback", "Contact", "Privacy", "Terms",
  ]);
});

test("the footer opens the privacy page, which says what is stored and when it is deleted", async ({ page }) => {
  await page.goto("/");
  await page.locator("body > footer").getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How long we keep things" })).toBeVisible();
  expect(await fitsTheWidth(page)).toBe(true);
});

test("the footer opens the terms page", async ({ page }) => {
  await page.goto("/");
  await page.locator("body > footer").getByRole("link", { name: "Terms" }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole("heading", { level: 1, name: "Terms" })).toBeVisible();
  expect(await fitsTheWidth(page)).toBe(true);
});

type HeaderLink = { name: string; left: number; right: number; height: number; wordsEnd: number; lines: number };

function headerLinks(page: Page): Promise<HeaderLink[]> {
  return page.locator(".landing .brand a").evaluateAll((links) =>
    links.filter((link) => link.checkVisibility()).map((link) => {
      const range = document.createRange();
      range.selectNodeContents(link);
      const words = range.getBoundingClientRect();
      const { left, right, height } = link.getBoundingClientRect();
      const lines = Math.round(words.height / parseFloat(getComputedStyle(link.querySelector(".photoji") ?? link).fontSize));
      return { name: link.textContent ?? "", left, right, height, wordsEnd: words.right, lines };
    }),
  );
}

for (const width of [320, 360, 375, 900, 1280]) {
  test(`a signed-in host's header links stay apart, on one line and level with the page edge at ${width}px`, async ({ page, context }) => {
    const token = randomBytes(32).toString("hex");
    runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', 'header-${width}@example.com', ${Date.now() + 3600_000})`);
    await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
    await page.setViewportSize({ width, height: 740 });
    const names = width < 900 ? ["photoji", "Pricing", "Your events"] : ["photoji", "How it works", "Pricing", "Your events"];
    for (const path of ["/", "/pricing"]) {
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      const links = await headerLinks(page);
      expect(links.map((link) => link.name)).toEqual(names);
      links.forEach((link, i) => {
        expect(link.lines, `${link.name} on ${path}`).toBe(1);
        expect(link.height, `${link.name} on ${path}`).toBeGreaterThanOrEqual(44);
        const next = links[i + 1];
        if (next) expect(next.left - link.right, `space after ${link.name} on ${path}`).toBeGreaterThanOrEqual(8);
      });
      const pageEdge = await page.locator(".landing .band").evaluate((band) => band.getBoundingClientRect().right - parseFloat(getComputedStyle(band).paddingRight));
      expect(Math.abs((links.at(-1)?.wordsEnd ?? 0) - pageEdge), `where the last link's words end on ${path}`).toBeLessThan(1);
      expect(await fitsTheWidth(page)).toBe(true);
    }
  });
}
