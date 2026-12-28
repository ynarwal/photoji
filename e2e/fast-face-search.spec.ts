import { qrMarkup } from "../src/core/qr";
import { expect, test, type Browser, type BrowserContext, type Page, type Request } from "./test";
import { ANA, BEN, drawFace } from "./drawn-faces";
import { standInFaceWorker } from "./face-stand-in";
import { addPhotosToEvent, hostEvent, signedInPage } from "./host-event";
import { joinAs } from "./join";
import { eventPaid, sendStripeEvent } from "./stripe";
import { BASE_URL, distinct, runSql } from "./worker";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const PHONE = { width: 390, height: 800 };

test.use({ viewport: PHONE });

type Sent = { url: string; headers: string; body: string };

// allHeaders, which adds cookies, never answers for a request the browser dropped.
function headersOf(request: Request): Promise<Record<string, string>> {
  const withoutCookies = new Promise<Record<string, string>>((resolve) => setTimeout(() => resolve(request.headers()), 5000));
  return Promise.race([request.allHeaders().catch(() => request.headers()), withoutCookies]);
}

function recordRequests(context: BrowserContext): { all(): Promise<Sent[]> } {
  const requests: Request[] = [];
  context.on("request", (request) => requests.push(request));
  return {
    all: () =>
      Promise.all(
        requests.map(async (request) => ({
          url: request.url(),
          headers: JSON.stringify(await headersOf(request)),
          body: request.postDataBuffer()?.toString("latin1") ?? "",
        })),
      ),
  };
}

function waysToWrite(key: string): string[] {
  const bytes = Buffer.from(key, "base64url");
  return [key, encodeURIComponent(key), bytes.toString("base64"), encodeURIComponent(bytes.toString("base64")), bytes.toString("hex"), bytes.toString("latin1")];
}

function waiting(eventId: number): number {
  return JSON.parse(runSql(`SELECT COUNT(*) AS n FROM photos WHERE event_id = ${eventId} AND id NOT IN (SELECT photo_id FROM face_records)`))[0].results[0].n;
}

function records(eventId: number): string[] {
  const [{ results }] = JSON.parse(runSql(`SELECT record FROM face_records WHERE event_id = ${eventId}`)) as [{ results: { record: string }[] }];
  return results.map(({ record }) => record);
}

async function addPhoto(page: Page, buffer: Buffer): Promise<string> {
  const before = await page.locator("#grid button.open").count();
  await page.locator("#pick").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer });
  await expect(page.locator("#grid figure:not(.uploading) button.open")).toHaveCount(before + 1);
  return (await page.locator("#grid button.open").first().getAttribute("data-id")) ?? "";
}

async function fullLink(host: Page): Promise<string> {
  await expect(host.locator("#event-links")).toHaveAttribute("data-ready", "1");
  return (await host.locator("section.event .copy").getAttribute("data-link")) ?? "";
}

async function takeSelfie(page: Page, buffer: Buffer): Promise<void> {
  await page.getByRole("button", { name: "Photos I’m in" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#selfie-sheet").getByRole("button", { name: "Take a selfie" }).click();
  await (await chooser).setFiles({ name: "selfie.png", mimeType: "image/png", buffer });
}

const copied = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function newPhone(browser: Browser): Promise<{ context: BrowserContext; phone: Page }> {
  const context = await browser.newContext({ viewport: PHONE });
  return { context, phone: await context.newPage() };
}

const checkedOnPhone = (sent: Sent[]) => sent.filter(({ url }) => /\/photos\/[0-9a-f-]+\/display$/.test(url));

test("a phone still offers to get the older photos ready after the host adds a new one", async ({ browser }) => {
  const anaPhoto = await drawFace(browser, ANA, { size: 480, background: "#506070", shiftX: 0 });
  const { host, id, path } = await hostEvent(browser, { name: "Many older", settings: "faces_enabled = 1", photos: 31 });
  await host.goto(path);
  const offer = host.getByText("31 photos can be made ready for fast face search.");
  await expect(offer).toBeVisible({ timeout: 30_000 });

  await host.locator("#pick").setInputFiles({ name: "ana.png", mimeType: "image/png", buffer: anaPhoto });
  await expect.poll(() => records(id).length, { timeout: 90_000 }).toBe(1);
  await expect(offer).toBeVisible();
  await expect(host.locator("#photo-prep-start")).toBeVisible();
});

test("a photo refused at the free limit gets no face data until the host pays, and then both the upload and the face step carry on", async ({ browser }) => {
  const anaPhoto = await drawFace(browser, ANA, { size: 480, background: "#506070", shiftX: 0 });
  const benPhoto = await drawFace(browser, BEN, { size: 480, background: "#c0b080", shiftX: 0 });
  const { host, id, path } = await hostEvent(browser, { name: "Full of faces", settings: "faces_enabled = 1, plan = 'free'" });
  addPhotosToEvent(path, 199);
  const fromHost = recordRequests(host.context());
  await host.goto(path);
  await host.locator("#pick").setInputFiles([
    { name: "ana.png", mimeType: "image/png", buffer: anaPhoto },
    { name: "ben.png", mimeType: "image/png", buffer: benPhoto },
  ]);
  const room = host.locator("#room");
  await expect(room).toContainText("1 photo is waiting");
  await expect.poll(() => records(id).length, { timeout: 90_000 }).toBe(1);
  const facesSent = async () => (await fromHost.all()).filter(({ url, body }) => url.endsWith("/face-records") && body !== "").flatMap(({ body }) => (JSON.parse(body) as { records: unknown[] }).records);
  expect(await facesSent()).toHaveLength(1);

  const [plans] = await Promise.all([host.context().waitForEvent("page"), room.getByRole("link", { name: "Upgrade for $19" }).click()]);
  expect(await sendStripeEvent(eventPaid(`faces_${id}`, id))).toBe(204);
  await plans.close();
  await expect(room).toBeHidden({ timeout: 30_000 });
  await expect.poll(() => records(id).length, { timeout: 90_000 }).toBe(2);
  expect(await facesSent()).toHaveLength(2);
});

test("adding a photo again on a later visit doesn't look for its faces again", async ({ browser }) => {
  const anaPhoto = await drawFace(browser, ANA, { size: 480, background: "#506070", shiftX: 0 });
  const benPhoto = await drawFace(browser, BEN, { size: 480, background: "#c0b080", shiftX: 0 });
  const { host, id, path } = await hostEvent(browser, { name: "Added twice", settings: "faces_enabled = 1" });
  const fromHost = recordRequests(host.context());
  await host.goto(path);
  const anaId = await addPhoto(host, anaPhoto);
  await expect.poll(() => records(id).length, { timeout: 90_000 }).toBe(1);

  const queueOpened = host.waitForResponse((response) => response.url().endsWith(`/host/events/${id}/face-records`));
  await host.reload();
  await queueOpened;
  const alreadyThere = host.waitForResponse((response) => response.url().endsWith("/photos/known"));
  await host.locator("#pick").setInputFiles({ name: "ana.png", mimeType: "image/png", buffer: anaPhoto });
  expect(await (await alreadyThere).json()).toMatchObject({ known: true, id: anaId });
  await expect(host.locator("#grid .uploading")).toHaveCount(0);
  await addPhoto(host, benPhoto);
  await expect.poll(() => records(id).length, { timeout: 60_000 }).toBe(2);

  const saved = (await fromHost.all()).filter(({ url, body }) => url.endsWith("/face-records") && body !== "");
  expect(saved.filter(({ body }) => body.includes(anaId))).toHaveLength(1);
});

test("the photographer's browser stores faces only it and the guests can read, and a guest with the link finds their photo without their phone looking through any", async ({ browser }) => {
  test.setTimeout(240_000);
  const anaPhoto = await drawFace(browser, ANA, { size: 480, background: "#506070", shiftX: 0 });
  const benPhoto = await drawFace(browser, BEN, { size: 480, background: "#c0b080", shiftX: 0 });
  const anaSelfie = await drawFace(browser, ANA, { size: 360, background: "#e0d0b0", shiftX: -30 });
  const { host, id, path } = await hostEvent(browser, { name: "Fast faces", settings: "faces_enabled = 1" });

  const early = await newPhone(browser);
  await early.phone.goto(path);
  await joinAs(early.phone, "Ben");
  await addPhoto(early.phone, benPhoto);
  await early.context.close();

  const fromHost = recordRequests(host.context());
  await host.goto(`/host/events/${id}`);
  const link = await fullLink(host);
  expect(link).toMatch(new RegExp(`^${BASE_URL}${path}#k=[A-Za-z0-9_-]{43}$`));
  await host.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await host.getByRole("button", { name: "Copy link" }).click();
  await expect.poll(() => copied(host)).toBe(link);
  await host.getByRole("button", { name: "Show QR code" }).click();
  const png = host.waitForEvent("download");
  await host.locator("#download-qr-png").click();
  await png;
  await host.goto(path);
  await expect.poll(() => waiting(id), { timeout: 90_000 }).toBe(0);
  await host.locator("#pick").setInputFiles({ name: "ana.png", mimeType: "image/png", buffer: anaPhoto });
  await expect(host.locator("#grid figure:not(.uploading) button.open")).toHaveCount(2);
  const anaId = (await host.locator("#grid button.open").first().getAttribute("data-id")) ?? "";
  await expect.poll(() => records(id).length, { timeout: 60_000 }).toBe(2);
  await expect(host.locator("#photo-prep")).toBeHidden();

  const { context, phone } = await newPhone(browser);
  const fromGuest = recordRequests(context);
  await phone.goto(link);
  expect(phone.url()).toBe(`${BASE_URL}${path}`);
  await joinAs(phone, "Ana");
  await takeSelfie(phone, anaSelfie);
  await expect(phone.locator("#found-progress")).toHaveText("Checked 2 of 2", { timeout: 90_000 });
  await expect(phone.locator("#found-grid button.open")).toHaveCount(1);
  await expect(phone.locator("#found-grid button.open")).toHaveAttribute("data-id", anaId);
  await expect(phone.locator("#found-slow")).toBeHidden();
  const whileSearching = await fromGuest.all();
  expect(whileSearching.filter(({ url }) => url.includes("/face-records"))).toHaveLength(1);
  expect(checkedOnPhone(whileSearching)).toEqual([]);
  expect(whileSearching.filter(({ body }) => body !== "").map(({ url, body }) => `${new URL(url).pathname} ${body}`)).toEqual([`${path}/name name=Ana`, `${path}/faces {"optin":true}`]);

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await phone.locator("#found-grid button.open").click();
  await phone.getByRole("button", { name: "Copy link to photo" }).click();
  const photoLink = link.replace("#k=", `#photo-${anaId}&k=`);
  await expect.poll(() => copied(phone)).toBe(photoLink);
  await phone.goto("about:blank");
  await phone.goto(photoLink);
  await expect(phone.locator("#viewer")).toBeVisible();
  expect(phone.url()).not.toContain("k=");
  await phone.goto(path);
  await phone.getByRole("button", { name: /^Change your name/ }).click();
  await phone.getByRole("button", { name: "Invite someone" }).click();
  await expect.poll(() => copied(phone)).toBe(link);

  const guestSent = await fromGuest.all();
  const key = link.slice(link.indexOf("#k=") + 3);
  const sent = [...(await fromHost.all()), ...guestSent];
  expect(sent.length).toBeGreaterThan(20);
  const stored = [...records(id), runSql(`SELECT * FROM events WHERE id = ${id}`)];
  for (const written of waysToWrite(key)) {
    expect(sent.filter(({ url, headers, body }) => [url, headers, body].some((part) => part.includes(written)))).toEqual([]);
    expect(stored.filter((text) => text.includes(written))).toEqual([]);
  }
  await context.close();
});

test("a guest whose link lost its last part still finds their photos, and is told why it is slow", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "No key", settings: "faces_enabled = 1" });
  await host.goto(`/host/events/${id}`);
  await fullLink(host);

  const { context, phone } = await newPhone(browser);
  await phone.goto(path);
  await joinAs(phone, "Cleo");
  await addPhoto(phone, distinct(PNG));
  const mine = await addPhoto(phone, distinct(PNG));
  await standInFaceWorker(context, [mine]);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await context.route(/\/photos\/[0-9a-f-]+\/thumb$/, async (route) => {
    if (route.request().resourceType() === "fetch") await held;
    await route.fallback();
  });
  await phone.reload();
  await takeSelfie(phone, PNG);
  await expect(phone.locator("#found-slow")).toHaveText("This is slow because the link you opened is missing its last part, so your phone looks through every photo itself. Ask the host for the event’s full link to make it fast.");
  release();
  await expect(phone.locator("#found-progress")).toHaveText("Checked 2 of 2");
  await expect(phone.locator("#found-grid button.open")).toHaveAttribute("data-id", mine);
  await expect(phone.locator("#found-slow")).toBeHidden();
  await context.close();
});

test("the QR codes, the copied link and the download all open the fast search, and a second browser says it has no key until the link is pasted there", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Two browsers", settings: "faces_enabled = 1" });
  await host.goto(`/host/events/${id}`);
  const link = await fullLink(host);
  await expect(host.locator("#missing-key")).toBeHidden();
  const markup = qrMarkup(link);
  const drawn = (selector: string, page: Page) => page.locator(selector).first().getAttribute("d");
  const expected = / d="([^"]+)"/.exec(markup)?.[1] ?? "no path";
  expect(await drawn("#qr-sheet .tile svg path", host)).toBe(expected);
  const downloaded = await host.locator("#download-qr").evaluate(async (a) => (await fetch((a as HTMLAnchorElement).href)).text());
  expect(downloaded).toBe(markup);
  await host.goto(`/host/events/${id}/cards`);
  await expect(host.locator("#event-links")).toHaveAttribute("data-ready", "1");
  expect(await drawn(".face .qr svg path", host)).toBe(expected);

  const [email] = JSON.parse(runSql(`SELECT host_email FROM events WHERE id = ${id}`))[0].results as { host_email: string }[];
  const laptop = await signedInPage(browser, email!.host_email, PHONE);
  await laptop.goto(`/host/events/${id}`);
  const note = laptop.locator("#missing-key");
  await expect(note).toBeVisible();
  await expect(note).toContainText("This browser doesn’t have this event’s face search key.");
  expect(await laptop.locator("section.event .copy").getAttribute("data-link")).toBe(`${BASE_URL}${path}`);
  const field = laptop.getByLabel("The event’s full link");
  await field.fill(`${BASE_URL}${path}`);
  await expect(note.getByRole("status")).toHaveText("That isn’t this event’s full link. It ends in # and a long code.");
  await field.fill(link);
  await expect(note).toBeHidden();
  expect(await laptop.locator("section.event .copy").getAttribute("data-link")).toBe(link);
  await laptop.reload();
  await expect(laptop.locator("#event-links")).toHaveAttribute("data-ready", "1");
  await expect(note).toBeHidden();
  await laptop.context().close();
});

test("a host's new event hands out no link until the key is on it", async ({ browser }) => {
  const { host, id } = await hostEvent(browser, { name: "First visit", settings: "faces_enabled = 1" });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await host.route(`**/host/events/${id}/face-key`, async (route) => {
    await held;
    await route.continue();
  });
  await host.goto(`/host/events/${id}`);
  const controls = ["section.event .copy", "#download-qr", "#download-qr-png", ".print"].map((selector) => host.locator(selector).first());
  for (const control of controls) await expect(control).toHaveJSProperty("inert", true);
  release();
  for (const control of controls) await expect(control).toHaveJSProperty("inert", false);
  await expect(host.locator("section.event .copy")).toHaveAttribute("data-link", /#k=[A-Za-z0-9_-]{43}$/);
});

test("a guest who has to give the event's password first keeps the key from the link", async ({ browser }) => {
  const { host, id, path } = await hostEvent(browser, { name: "Behind a password", settings: "faces_enabled = 1" });
  await host.goto(`/host/events/${id}`);
  const link = await fullLink(host);
  const set = await host.request.post(`/host/events/${id}/password`, { form: { protect: "1", password: "confetti" }, headers: { origin: BASE_URL } });
  expect(set.status()).toBeLessThan(400);

  const { context, phone } = await newPhone(browser);
  await phone.goto(link);
  expect(phone.url()).toBe(`${BASE_URL}${path}`);
  await phone.locator("input[type=password]").fill("confetti");
  await phone.locator("input[type=password]").press("Enter");
  await expect(phone.locator("#event-links")).toHaveAttribute("data-ready", "1");
  await context.close();
});
