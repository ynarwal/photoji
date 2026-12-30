import { addPhoto, hostEvent } from "./host-event";
import { joinAs } from "./join";
import { photoFile } from "./photo-formats";
import { expect, test, type Page } from "./test";
import { BASE_URL, runSql } from "./worker";

function like(photoId: string, guest: number, name: string): void {
  runSql(`INSERT INTO guest_likes (photo_id, guest_id, guest_name, created_at) VALUES ('${photoId}', '${String(guest).padStart(8, "0")}-0000-4000-8000-000000000000', '${name}', ${guest})`);
}

function addNamedPhoto(eventId: number, fileName: string | null): string {
  const id = addPhoto(eventId, "Host");
  if (fileName !== null) runSql(`UPDATE photos SET original_name = '${fileName}' WHERE id = '${id}'`);
  return id;
}

const favourites = (page: Page) => page.locator("#favourites");

test("a client taps hearts, and the photographer copies those file names with the keyboard", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Priya and Sam" });
  await host.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE_URL });
  await host.goto(`/host/events/${id}`);
  await expect(favourites(host)).toHaveCount(0);

  await host.goto(path);
  await host.locator("#pick").setInputFiles([
    { name: "DSC_0412.jpg", mimeType: "image/jpeg", buffer: photoFile("plain.jpg") },
    { name: "DSC_0415.png", mimeType: "image/png", buffer: photoFile("photo.png") },
  ]);
  await expect(host.locator("#grid button.open")).toHaveCount(2);

  const list = host.waitForResponse((response) => response.url().endsWith("/favourites"));
  await host.goto(`/host/events/${id}`);
  await favourites(host).scrollIntoViewIfNeeded();
  expect((await list).status()).toBe(200);
  await expect(favourites(host)).toContainText("Ask your client to tap the heart");
  await expect(favourites(host).getByRole("link")).toHaveCount(0);

  const client = await (await browser.newContext()).newPage();
  await client.goto(path);
  await joinAs(client, "Priya");
  for (const place of [0, 1]) {
    await client.locator("#grid button.open").nth(place).click();
    const saved = client.waitForResponse((response) => response.url().endsWith("/like") && response.request().method() === "POST");
    await client.locator("#like-full").click();
    expect((await saved).status()).toBe(200);
    await client.locator("#close").click();
  }

  await host.goto(`/host/events/${id}`);
  const priya = favourites(host).getByRole("link", { name: "Priya 2 photos" });
  await priya.focus();
  await host.keyboard.press("Enter");
  await expect(host.getByRole("heading", { level: 1 })).toHaveText("Liked by Priya");
  await expect(host.locator(".liked img")).toHaveCount(2);
  await expect.poll(() => host.locator(".liked img").evaluateAll((images: HTMLImageElement[]) => images.every((image) => image.naturalWidth > 0))).toBe(true);

  await host.getByRole("button", { name: "Copy file names" }).focus();
  await host.keyboard.press("Enter");
  await expect(host.getByRole("status")).toHaveText("Copied 2 file names");
  const names = await host.evaluate(() => navigator.clipboard.readText());
  expect(names.split(", ").sort()).toEqual(["DSC_0412", "DSC_0415"]);
  await expect(host.getByRole("textbox", { name: "File names" })).toBeHidden();

  await host.getByRole("link", { name: "Priya and Sam" }).click();
  await expect(host).toHaveURL(`${BASE_URL}/host/events/${id}#favourites`);
  await expect(priya).toBeInViewport();
});

test("a browser that refuses to copy shows the names selected instead", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "No clipboard" });
  for (const name of ["DSC_0001.jpg", "DSC_0002.jpg", null]) like(addNamedPhoto(id, name), 1, "Sam");
  await host.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await host.goto(`/host/events/${id}`);
  await favourites(host).getByRole("link", { name: "Sam 3 photos" }).click();
  await expect(host.getByText("1 photo has no file name to copy.")).toBeVisible();
  await host.getByRole("button", { name: "Copy file names" }).click();
  await expect(host.getByRole("status")).toContainText("Couldn’t copy.");
  const box = host.getByRole("textbox", { name: "File names" });
  await expect(box).toBeFocused();
  expect(await box.evaluate((area: HTMLTextAreaElement) => area.value.slice(area.selectionStart, area.selectionEnd))).toBe("DSC_0001, DSC_0002");
});

test("the list waits until the card is on screen, opens in full with the keyboard, and says when it can't load", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Many guests", viewport: { width: 360, height: 500 } });
  const photo = addNamedPhoto(id, "DSC_0001.jpg");
  for (let guest = 1; guest <= 8; guest++) like(photo, guest, `Guest ${guest}`);
  const asked: string[] = [];
  host.on("request", (request) => {
    if (request.url().endsWith("/favourites")) asked.push(request.url());
  });

  await host.goto(`/host/events/${id}`, { waitUntil: "networkidle" });
  expect(asked).toEqual([]);
  await favourites(host).scrollIntoViewIfNeeded();
  await expect(favourites(host).getByRole("link")).toHaveCount(5);
  await favourites(host).locator("summary", { hasText: "Show all 8" }).focus();
  await host.keyboard.press("Enter");
  await expect(favourites(host).getByRole("link")).toHaveCount(8);
  expect(asked).toHaveLength(1);

  await host.route("**/favourites", (route) => route.abort());
  await host.reload();
  await favourites(host).scrollIntoViewIfNeeded();
  await expect(favourites(host).getByRole("status")).toHaveText("Couldn’t load the list. Check your signal, then reload the page.");
});

test("with likes off the card shows only the picks from before", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "Likes off", settings: "likes_enabled = 0" });
  const photo = addNamedPhoto(id, "DSC_0001.jpg");
  const list = host.waitForResponse((response) => response.url().endsWith("/favourites"));
  await host.goto(`/host/events/${id}`);
  expect((await list).status()).toBe(200);
  await expect(favourites(host)).toBeHidden();

  like(photo, 1, "Sam");
  await host.reload();
  await expect(favourites(host).getByRole("link", { name: "Sam 1 photo" })).toBeVisible();
  await expect(favourites(host)).toContainText("Likes are off");
});
