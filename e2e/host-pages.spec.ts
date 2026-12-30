import { createHash, randomBytes } from "node:crypto";
import { hostEvent } from "./host-event";
import { goToHostPage } from "./host-pages";
import { expect, test } from "./test";
import { BASE_URL, runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");

test("each page of the host's event shows only its own part, and a save stays on its page", async ({ browser }) => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  runSql(`INSERT INTO sessions (token_hash, email, expires_at) VALUES ('${tokenHash}', 'pages-${RUN}@example.com', ${Date.now() + 3600_000})`);
  const context = await browser.newContext();
  await context.addCookies([{ name: "session", value: token, url: BASE_URL }]);
  const page = await context.newPage();
  await page.goto("/host/new");
  await page.getByLabel("Event name").fill(`Pages ${RUN}`);
  await page.getByLabel("Date").fill(TODAY);
  await page.getByRole("button", { name: "Create event" }).click();
  await expect(page).toHaveURL(/\/host\/events\/\d+$/);
  const eventUrl = page.url();

  const nav = page.getByRole("navigation", { name: "Event pages" });
  const headings = {
    Share: page.getByRole("heading", { name: "Share with guests" }),
    "Look": page.getByRole("heading", { name: "Look", exact: true }),
    "More options": page.getByRole("heading", { name: "More options", exact: true }),
    Stats: page.getByRole("heading", { name: "Stats", exact: true }),
  };
  const paths = { Share: "", "Look": "/guest-page", "More options": "/settings", Stats: "/stats" };
  for (const name of ["Look", "More options", "Stats", "Share"] as const) {
    if (name === "Stats") await page.locator("#settings-card").getByRole("link", { name: /^Stats/ }).click();
    else await nav.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(`${eventUrl}${paths[name]}`);
    if (name === "Stats") await expect(nav.getByRole("link", { name: "More options", exact: true })).toHaveAttribute("aria-current", "true");
    else await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    for (const [other, heading] of Object.entries(headings)) {
      if (other === name) await expect(heading).toBeVisible();
      else await expect(heading).toHaveCount(0);
    }
  }
  await expect(page.getByRole("button", { name: "Revoke link" })).toHaveCount(0);

  await page.goto(`${eventUrl}/settings`);
  await expect(page.getByRole("button", { name: "Revoke link" })).toBeVisible();
  await expect(headings.Share).toHaveCount(0);

  const reactions = page.locator('[data-sheet="reactions-sheet"]');
  await reactions.click();
  await page.getByRole("switch", { name: "Comments", exact: true }).uncheck();
  await expect(reactions).toContainText("Likes only");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(`${eventUrl}/settings`);

  await nav.getByRole("link", { name: "Look", exact: true }).click();
  await page.getByRole("button", { name: /^Name and date/ }).click();
  await page.getByRole("textbox", { name: "Event name" }).fill(`Pages renamed ${RUN}`);
  await page.locator(".details").getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(`${eventUrl}/guest-page`);
  await expect(page.getByRole("heading", { name: `Pages renamed ${RUN}` })).toBeVisible();
  await expect(headings.Look).toBeVisible();
  await page.goto(`${eventUrl}/settings`);
  await expect(reactions).toContainText("Likes only");

  await page.goto(`${eventUrl}#stats`);
  await expect(page).toHaveURL(`${eventUrl}/stats`);
  await expect(headings.Stats).toBeVisible();
});

test("an extra shows on the event's first page only while it is on, and its line opens and closes by keyboard", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: `Extras ${RUN}`, settings: "just_me = 1" });
  await host.goto(`/host/events/${id}`);
  const extras = host.locator("#switched-on");
  await expect(extras.getByRole("button")).toHaveCount(0);

  await goToHostPage(host, "More options");
  await host.getByRole("button", { name: /^Let guests add photos/ }).click();
  await host.getByRole("switch", { name: "Let guests add photos" }).click();
  await expect(host.locator("#toast")).toHaveText("Saved");

  await goToHostPage(host, "Share");
  const line = extras.getByRole("button", { name: /^Let guests add photos/ });
  await expect(line).toContainText("On");
  await line.focus();
  await host.keyboard.press("Enter");
  const guestUploads = host.getByRole("switch", { name: "Let guests add photos" });
  await guestUploads.focus();
  await host.keyboard.press("Space");
  await expect(line).toHaveCount(0);
  await expect(guestUploads).toBeFocused();
  await host.keyboard.press("Escape");
  await expect(host.locator("#just-me-sheet")).toBeHidden();
  await expect(extras).toBeFocused();
});
