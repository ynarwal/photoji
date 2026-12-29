import { type Browser, type BrowserContext, expect, type Page, test } from "./test";
import { standInFaceWorker } from "./face-stand-in";
import { hostEvent } from "./host-event";
import { joinAs } from "./join";
import { distinct, runSql } from "./worker";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const FIRST_SCREEN = "just_me = 1, faces_enabled = 1";
const TAB = "faces_enabled = 1";
const NO_SELFIE = "No selfie yet. If the camera won’t open, a picture of you works too.";
const AGREED = 'faces {"optin":true}';

async function openEvent(browser: Browser, page: Page, settings: string): Promise<{ id: number; match: string }> {
  const { id, path } = await hostEvent(browser, { name: "Agreeing", photos: 3, settings });
  await page.goto(path);
  if (settings === TAB) {
    await joinAs(page, "Ana");
    await page.reload();
  }
  const match = await page.locator("#grid button.open").first().getAttribute("data-id");
  await standInFaceWorker(page.context(), [match!]);
  return { id, match: match! };
}

function watch(context: BrowserContext): { sent: string[]; lists: string[] } {
  const sent: string[] = [];
  const lists: string[] = [];
  context.on("request", (request) => {
    const { pathname, search } = new URL(request.url());
    if (request.method() !== "GET") sent.push(`${pathname.split("/").at(-1)} ${request.postData()}`);
    else if (pathname.endsWith("/face-records") || search.includes("fragment=1")) lists.push(pathname + search);
  });
  return { sent, lists };
}

const agreements = (eventId: number): number => JSON.parse(runSql(`SELECT COUNT(*) AS n FROM face_optins WHERE event_id = ${eventId}`))[0].results[0].n;

// The face worker is the one thing the tap asks for, so once it has been, anything else would have been too.
async function tapAndCancel(page: Page, tap: () => Promise<void>): Promise<void> {
  const camera = page.waitForEvent("filechooser");
  const worker = page.context().waitForEvent("request", (request) => request.url().includes("/assets/face-worker"));
  await tap();
  await Promise.all([camera, worker]);
  await page.locator("#selfie-input").dispatchEvent("cancel");
  await expect(page.locator("#selfie-status")).toHaveText(NO_SELFIE);
}

async function choose(page: Page, tap: () => Promise<void>, buffer = PNG): Promise<void> {
  const camera = page.waitForEvent("filechooser");
  await tap();
  await (await camera).setFiles({ name: "selfie.png", mimeType: "image/png", buffer });
}

const inSheet = (page: Page) => page.locator("#selfie-sheet").getByRole("button", { name: "Take a selfie" }).click();

test("on the first screen a guest reads where the selfie goes, and agrees by choosing one, not by tapping or cancelling", async ({ browser, context, page }) => {
  const { id, match } = await openEvent(browser, page, FIRST_SCREEN);
  const start = page.locator("#found-start");
  await expect(start.getByText("Take a selfie, and your phone picks out the photos you’re in. The selfie never leaves your phone.")).toBeInViewport();
  const { sent, lists } = watch(context);

  await tapAndCancel(page, () => start.getByRole("button", { name: "Take a selfie" }).click());
  expect(sent).toEqual([]);
  expect(lists).toEqual([]);
  expect(agreements(id)).toBe(0);

  let save = () => {};
  const isLetGo = new Promise<void>((resolve) => (save = resolve));
  await context.route(/\/e\/[0-9a-f]+\/faces$/, async (route) => {
    await isLetGo;
    await route.continue();
  });
  const saving = page.waitForRequest((request) => request.method() === "POST");
  await choose(page, () => inSheet(page), distinct(PNG));
  await saving;
  await expect(page.getByText("Looking for you…")).toBeVisible();
  expect(lists).toEqual([]);

  save();
  await expect(page.locator("#found-title")).toHaveText("You’re in 1 photo");
  await expect(page.locator("#found-grid button.open")).toHaveAttribute("data-id", match);
  expect(lists).toHaveLength(1);
  expect(sent).toEqual([AGREED]);
  expect(agreements(id)).toBe(1);
});

test("in the tab, cancelling saves nothing for a new guest and changes nothing for one who agreed before", async ({ browser, context, page }) => {
  const { id } = await openEvent(browser, page, TAB);
  const { sent, lists } = watch(context);
  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await tapAndCancel(page, () => inSheet(page));
  expect(sent).toEqual([]);
  expect(lists).toEqual([]);
  expect(agreements(id)).toBe(0);

  await choose(page, () => inSheet(page));
  await expect(page.locator("#found-title")).toHaveText("You’re in 1 photo");
  expect(sent).toEqual([AGREED]);

  await page.reload();
  await page.getByRole("button", { name: "Photos I’m in" }).click();
  await expect(page.locator("#found-progress")).toHaveText("Checked 3 of 3");
  await page.getByRole("button", { name: "Take a new selfie" }).click();
  await tapAndCancel(page, () => inSheet(page));
  await page.locator("#selfie-sheet").getByRole("button", { name: "Close" }).click();
  await expect(page.locator("#found-grid button.open")).toHaveCount(1);
  expect(sent).toEqual([AGREED]);
  expect(agreements(id)).toBe(1);
});

test("a choice that can't be saved stops the search before it asks for anything, and the next selfie tries again", async ({ browser, context, page }) => {
  const { id } = await openEvent(browser, page, FIRST_SCREEN);
  const { sent, lists } = watch(context);
  const saving = /\/e\/[0-9a-f]+\/faces$/;
  await context.route(saving, (route) => route.fulfill({ status: 500, body: "no" }));
  await choose(page, () => page.locator("#found-start").getByRole("button", { name: "Take a selfie" }).click());
  await expect(page.locator("#selfie-status")).toHaveText("Couldn’t save your choice. Check your signal and try again.");
  await expect(page.getByText("Looking for you…")).toBeHidden();
  expect(lists).toEqual([]);

  await context.unroute(saving);
  await choose(page, () => inSheet(page));
  await expect(page.locator("#found-title")).toHaveText("You’re in 1 photo");
  expect(sent).toEqual([AGREED, AGREED]);
  expect(agreements(id)).toBe(1);
});
