import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page } from "./test";
import { addPhotosToEvent, hostEvent, signedInPage } from "./host-event";
import { eventPaid, fullyRefunded, sendStripeEvent } from "./stripe";
import { runSql, TODAY } from "./worker";

const RUN = randomBytes(3).toString("hex");
const VIEWPORT = { width: 360, height: 740 };

test.use({ viewport: VIEWPORT });

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("the host of a new event sees how full it is, and what an upgrade costs and brings", async ({ browser }) => {
  const host = await signedInPage(browser, `upgrade-${RUN}@example.com`);
  await host.goto("/host/new");
  await host.getByLabel("Event name").fill(`Upgrade party ${RUN}`);
  await host.getByLabel("Date").fill(TODAY);
  await host.getByRole("button", { name: "Create event" }).click();
  await expect(host).toHaveURL(/\/host\/events\/\d+$/);

  const card = host.locator(".upgrade-card");
  const sheet = host.locator("#upgrade-sheet");
  await expect(sheet).toBeHidden();
  await expect(host.getByRole("heading", { name: "Free plan" })).toBeVisible();
  await expect(card.locator(".count")).toHaveText("0 of 200 photos");
  await expect(card.getByRole("button", { name: /^Refund/ })).toHaveCount(0);
  await card.getByRole("button", { name: /^Upgrade\s*\$19$/ }).click();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("listitem")).toHaveText([
    "Up to 5,000 photos, and any number of guests",
    "Kept for 90 days after the event’s last day",
    "Slideshow, approval, password, invite-only and the surprise reveal",
  ]);
  await expect(sheet).toContainText("Refund it from this event’s page within 14 days and get everything back.");
  expect((await sheet.getByRole("button", { name: "Pay $19" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await fits(host)).toBe(true);
});

test("the link in the limit email signs the host in and opens the upgrade sheet, and shows a stranger nothing", async ({ browser }) => {
  const email = `upgrade-link-${RUN}@example.com`;
  const name = `Email upgrade party ${RUN}`;
  const { id } = await hostEvent(browser, { name, settings: `plan = 'free', host_email = '${email}'` });
  const upgradePath = `/host/events/${id}/upgrade`;

  const stranger = await browser.newPage({ viewport: VIEWPORT });
  await stranger.goto(upgradePath);
  await expect(stranger).toHaveURL(/\/login\?next=/);
  await expect(stranger.getByText("Sign in to upgrade your event.")).toBeVisible();
  await expect(stranger.locator("body")).not.toContainText(name);
  await stranger.close();

  const loginToken = randomBytes(32).toString("hex");
  const loginHash = createHash("sha256").update(loginToken).digest("hex");
  runSql(`INSERT INTO login_tokens (token_hash, email, expires_at, code) VALUES ('${loginHash}', '${email}', ${Date.now() + 600_000}, '000000')`);
  const host = await browser.newPage({ viewport: VIEWPORT });
  await host.goto(`/login/verify?token=${loginToken}&next=${encodeURIComponent(upgradePath)}`);
  await host.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(host).toHaveURL(new RegExp(`/host/events/${id}$`));
  await expect(host.locator("#upgrade-sheet")).toBeVisible();
  await expect(host.locator("#upgrade-sheet").getByRole("button", { name: "Pay $19" })).toBeVisible();
  await host.close();
});

test.describe("without the service worker, which would send the payment past the stand-in for Stripe", () => {
  test.use({ serviceWorkers: "block" });

  test("a host pays for an event with 210 photos on the way, then refunds it and keeps every photo", async ({ browser }) => {
    const { host, id, path } = await hostEvent(browser, { name: "Big party", settings: "plan = 'free'" });
    const payment = `paid_${RUN}`;
    await host.goto(`/host/events/${id}`);
    await host.getByRole("button", { name: /^Upgrade/ }).click();
    let posted: string | null = null;
    // Stands in for Stripe, which confirms the payment and sends the host back to this address.
    await host.route(`**/host/events/${id}/upgrade`, async (route) => {
      posted = route.request().postData();
      expect(await sendStripeEvent(eventPaid(payment, id))).toBe(204);
      await route.fulfill({ status: 303, headers: { location: `/host/events/${id}?checkout=done` } });
    });
    await host.locator("#upgrade-sheet").getByRole("button", { name: "Pay $19" }).click();

    const card = host.locator(".upgrade-card");
    await expect(host.locator("#payment-done")).toContainText("Thanks, your payment went through. This event now has room for 5,000 photos");
    expect(Object.fromEntries(new URLSearchParams(posted ?? ""))).toEqual({ currency: "usd" });
    await expect(host.getByRole("heading", { name: "Paid plan" })).toBeVisible();
    await expect(card.getByRole("button", { name: /^Upgrade/ })).toHaveCount(0);
    await expect(host.locator("#upgrade-sheet")).toHaveCount(0);

    addPhotosToEvent(path, 210);
    await host.goto(`/host/events/${id}`);
    await expect(card.locator(".count")).toHaveText("210 of 5,000 photos");
    await expect(card).toContainText("You can get a full refund for 14 more days.");
    await card.getByRole("button", { name: "Refund this event" }).click();
    const sheet = host.locator("#refund-sheet");
    await expect(sheet).toContainText("No photo is deleted");
    expect(await fits(host)).toBe(true);
    // Stands in for the refund Stripe makes, and the webhook it sends.
    await host.route(`**/host/events/${id}/refund`, async (route) => {
      expect(await sendStripeEvent(fullyRefunded(payment))).toBe(204);
      await route.fulfill({ status: 303, headers: { location: `/host/events/${id}?refunded` } });
    });
    await sheet.getByRole("button", { name: "Refund and go back to free" }).click();
    await expect(host.locator("#payment-done")).toContainText("Your refund is on its way.");
    await expect(host.getByRole("heading", { name: "Free plan" })).toBeVisible();
    await expect(card.locator(".count")).toHaveText("210 of 200 photos");
    await expect(host.locator("#photos-full")).toContainText("They all stay until the event expires.");
    await expect(card.getByRole("button", { name: "Refund this event" })).toHaveCount(0);
  });
});

test("an event that bought one of the old sizes is paid, with nothing to upgrade to", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Old plan", settings: "plan = 'guests_25'" });
  await host.goto("/host");
  await expect(host.locator(".row-wrap .tags small").first()).toHaveText("Paid");
  await expect(host.locator(".row-wrap").getByRole("link", { name: /^Upgrade/ })).toHaveCount(0);

  await host.goto(`/host/events/${id}/upgrade`);
  await expect(host.getByRole("heading", { name: "Paid plan" })).toBeVisible();
  await expect(host.locator(".upgrade-card .count")).toHaveText("0 of 5,000 photos");
  await expect(host.locator(".upgrade-card")).toContainText("there’s nothing more to pay");
  await expect(host.getByRole("button", { name: /^(Upgrade|Refund)/ })).toHaveCount(0);
  await expect(host.locator("#upgrade-sheet")).toHaveCount(0);
});

test("the plan card's row of marks fits a small phone and a wide screen, on either plan", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Marks", viewport: { width: 320, height: 640 } });
  addPhotosToEvent(path, 100);
  for (const [plan, marksOn] of [["free", 25], ["paid", 1]] as const) {
    runSql(`UPDATE events SET plan = '${plan}' WHERE id = ${id}`);
    for (const width of [320, 1280]) {
      await host.setViewportSize({ width, height: 640 });
      await host.goto(`/host/events/${id}`);
      const card = host.locator(".upgrade-card");
      const label = `${plan} at ${width}px`;
      await expect(card.locator(".ticks i"), label).toHaveCount(50);
      await expect(card.locator(".ticks i.on"), label).toHaveCount(marksOn);
      const cardBox = (await card.boundingBox())!;
      const last = (await card.locator(".ticks i").last().boundingBox())!;
      expect(last.width, label).toBeGreaterThanOrEqual(1.5);
      expect(last.x + last.width, label).toBeLessThanOrEqual(cardBox.x + cardBox.width - 20);
      expect(await fits(host), label).toBe(true);
    }
  }
});
