import { hostEvent } from "./host-event";
import { expect, test, type Page } from "./test";
import { runSql } from "./worker";

const STUDIO = "Lena Park Photography";
const PHONE = { width: 360, height: 740 };
const TAKING_REQUESTS = `booking_name = '${STUDIO}', booking_shown = 1`;

test.use({ viewport: PHONE });

async function openForm(page: Page) {
  await page.getByRole("button", { name: `Book ${STUDIO}` }).click();
  const sheet = page.getByRole("dialog", { name: `Book ${STUDIO}` });
  await expect(sheet).toBeVisible();
  return sheet;
}

test("a guest asks to book the photographer, who reads and deletes the request", async ({ browser, page }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Booking", photos: 2, settings: "just_me = 1" });
  await page.goto(path);
  await expect(page.locator("#grid figure")).toHaveCount(2);
  await expect(page.locator("#book")).toHaveCount(0);

  await host.goto(`/host/events/${id}/settings`);
  const row = host.locator('[data-sheet="booking-sheet"]');
  await expect(row.locator(".value")).toHaveText("Off");
  await row.click();
  const setting = host.getByRole("dialog", { name: "Book button" });
  await setting.getByLabel("Business name").fill(STUDIO);
  await setting.getByRole("button", { name: "Show the button" }).click();
  await expect(row.locator(".value")).toHaveText("On");

  await page.reload();
  const sheet = await openForm(page);
  await expect(sheet.getByText(`Your details go to ${STUDIO} by email.`)).toBeVisible();
  await sheet.getByLabel("Your name").fill("Sam Lee");
  await sheet.getByLabel("Email or phone").fill("sam@example.com");
  await sheet.getByLabel("Message (optional)").fill("Are you free on 6 June?");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(sheet.getByText(`Sent. ${STUDIO} can now reach you at sam@example.com.`)).toBeVisible();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator("#grid figure")).toHaveCount(2);

  await host.goto(`/host/events/${id}`);
  const leads = host.locator("#leads");
  await expect(leads.getByRole("heading", { name: "Booking requests (1)" })).toBeVisible();
  await expect(leads.getByText("Are you free on 6 June?")).toBeVisible();
  await expect(leads.getByRole("link", { name: "sam@example.com" })).toHaveAttribute("href", "mailto:sam@example.com");
  await leads.getByRole("button", { name: "Delete the request from Sam Lee" }).click();
  const confirm = host.getByRole("dialog", { name: "Delete the request from Sam Lee?" });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Delete request" }).click();
  await expect(leads).toHaveCount(0);
});

test("the form says what is wrong beside the field, and keeps what was typed", async ({ browser, page }) => {
  const { path } = await hostEvent(browser, { name: "Booking form", settings: TAKING_REQUESTS });
  await page.goto(path);
  const sheet = await openForm(page);
  const name = sheet.getByLabel("Your name");
  const contact = sheet.getByLabel("Email or phone");
  const send = sheet.getByRole("button", { name: "Send" });
  await send.click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAccessibleDescription("Type your name.");

  await name.fill("Sam");
  await contact.fill("sam@example");
  await send.click();
  await expect(contact).toBeFocused();
  await expect(contact).toHaveAccessibleDescription("That doesn’t look like an email address or phone number.");
  await expect(name).not.toHaveAttribute("aria-invalid");

  await page.route("**/book", (route) => route.abort());
  await contact.fill("0400 000 000");
  await send.click();
  await expect(sheet.getByRole("alert")).toContainText("Check your signal");
  await expect(contact).toHaveValue("0400 000 000");
  await expect(contact).not.toHaveAttribute("aria-invalid");

  await page.unroute("**/book");
  await send.click();
  await expect(sheet.getByText("can now reach you at 0400 000 000.")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await openForm(page);
  await expect(name).toHaveValue("");
  await expect(send).toBeVisible();
});

test("a guest who has sent too many is told to try later", async ({ browser, page }) => {
  const { id, path } = await hostEvent(browser, { name: "Booking flood", settings: TAKING_REQUESTS });
  runSql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 50) INSERT INTO lead_attempts (event_id, ip, attempted_at) SELECT ${id}, 'x' || i, ${Date.now()} FROM n`);
  await page.goto(path);
  const sheet = await openForm(page);
  await sheet.getByLabel("Your name").fill("Sam");
  await sheet.getByLabel("Email or phone").fill("sam@example.com");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(sheet.getByRole("alert")).toContainText("try again later");
});

test("Back closes the form, and the button has the focus again", async ({ browser, page }) => {
  const { path } = await hostEvent(browser, { name: "Booking back", settings: TAKING_REQUESTS });
  await page.goto(path);
  const sheet = await openForm(page);
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(path);
  await expect(page.locator("#book-open")).toBeFocused();
});

test("the photographer can hide the button again, and keeps the requests they have", async ({ browser, page }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Booking hidden", settings: TAKING_REQUESTS });
  runSql(`INSERT INTO leads (event_id, name, contact_kind, contact, created_at, emailed_at) VALUES (${id}, 'Sam', 'phone', '0400 000 000', ${Date.now()}, 1)`);
  await host.goto(`/host/events/${id}/settings`);
  const row = host.locator('[data-sheet="booking-sheet"]');
  await row.click();
  await host.getByRole("button", { name: "Hide the button" }).click();
  await expect(row.locator(".value")).toHaveText("Off");
  await page.goto(path);
  await expect(page.locator("#book")).toHaveCount(0);
  await host.goto(`/host/events/${id}`);
  await expect(host.locator("#leads").getByRole("link", { name: "0400 000 000" })).toHaveAttribute("href", "tel:0400000000");
});
