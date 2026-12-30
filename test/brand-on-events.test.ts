import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { runDigests, runExpiry, runHostSummaries, runRecaps } from "../src/index";
import { emailBody, FROM_ADDRESS, guestEmailLook } from "../src/core/email";
import { APP_NAME } from "../src/core/html";
import { makeEvent, open, ORIGIN, saveRow, send, signIn, type MadeEvent } from "./brand-helpers";

const VERA = "vera-events@example.com";
const PLAIN = "plain-events@example.com";
const NAME = "Vera Lind Photography";
const GREEN = "#0b6e4f";
const LOGO = `${"d4".repeat(16)}-300x80.png`;
const CARD = `${"d4".repeat(16)}-card.jpg`;
const LOGO_IMAGE = `<img src="/brand-logos/${LOGO}" width="300" height="80" alt=""`;
const DAY = 24 * 60 * 60 * 1000;
const COMPANY_ORIGIN = "https://photos.brand-acme.test";
const INVITATION = 'href="/host/new"';

let vera = "";
let plain = "";
let branded: MadeEvent;
let unbranded: MadeEvent;

async function addPhoto(eventId: number, createdAt = Date.now()): Promise<void> {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, guest_id, content_type, created_at, starred_at) VALUES (?, ?, 'Ann', 'g1', 'image/jpeg', ?, ?)").bind(crypto.randomUUID(), eventId, createdAt, createdAt).run();
}

beforeAll(async () => {
  vera = await signIn(VERA);
  plain = await signIn(PLAIN);
  await saveRow(VERA, { name: NAME, colour: GREEN, website: "https://veralind.com/", logo: LOGO, card: CARD });
  branded = await makeEvent(VERA);
  unbranded = await makeEvent(PLAIN);
  await addPhoto(branded.id);
  await addPhoto(unbranded.id);
});

afterEach(() => vi.restoreAllMocks());

const guestPage = async ({ token }: MadeEvent, origin = ORIGIN) => (await open(`/e/${token}`, "guest_name=Zoe", origin)).text;

describe("a guest's page of a branded event", () => {
  it("has the logo, the name, the website and the colour in both modes, with no extra page or style request", async () => {
    const page = await guestPage(branded);
    expect(page).toContain(`<div class="from">${LOGO_IMAGE}`);
    expect(page).toContain(`<p>Photos from <strong>${NAME}</strong></p>`);
    expect(page).not.toContain("Your photographer");
    expect(page).toContain('<a class="website" href="https://veralind.com/" target="_blank" rel="noopener noreferrer nofollow">veralind.com</a>');
    expect(page).toContain(`@media (prefers-color-scheme: light) { html:root { --accent: ${GREEN}; --accent-fg: #f8f8f8;`);
    expect(page).toContain("--brand-line: 4px solid");
    expect(page).toContain(`<title>Ana &#38; Theo · ${NAME}</title>`);
    expect(page).not.toContain(`/e/${branded.token}/theme/`);
  });

  it("looks the way the preview on the brand page showed it: whose photos, the event, the headline, the crowd, the button", async () => {
    const withFaces = await makeEvent(VERA, { faces_enabled: 1, just_me: 1, plan: "event" });
    await addPhoto(withFaces.id);
    const page = await guestPage(withFaces);
    const { text: brandPage } = await open("/host/brand", vera);
    const preview = brandPage.split('data-mode="light"')[1]!.split("</figure>")[0]!;
    const inOrder = [/<img[^>]+brand-logos/, /Photos from <strong[^>]*>Vera Lind Photography<\/strong>/, /veralind\.com</, /Find your photos/, /<img[^>]+\/assets\/crowd\.[^>]+>/, />\s*Take a selfie\s*</];
    for (const [where, html] of [["preview", preview], ["guest page", page]] as const) {
      const places = inOrder.map((part) => html.search(part));
      expect(places, where).not.toContain(-1);
      expect(places, where).toEqual([...places].sort((a, b) => a - b));
    }
    expect(brandPage).not.toContain("Your photographer");
    expect(brandPage).toContain(".preview .top img:not([hidden]) + .from strong { font: 600 11px/1.4 var(--font); letter-spacing: 0; }");
    expect(brandPage).toContain("#logo-now { display: block; width: auto; height: auto; max-width: min(240px, 100%); max-height: 96px; margin: var(--space-md) 0 0; border-radius: var(--radius-mark);");
  });

  it("puts the photographer above the event's name, so the page opens as theirs", async () => {
    const page = await guestPage(branded);
    expect(page.indexOf('<body class="event')).toBeLessThan(page.indexOf('id="book"'));
    expect(page.indexOf('id="book"')).toBeLessThan(page.indexOf('id="top"'));
    expect(page.match(/id="book"/g)).toHaveLength(1);
    expect(page).not.toContain('class="band-logo"');
  });

  it("reaches every event the photographer has or makes later, and changes with the brand", async () => {
    expect(await guestPage(await makeEvent(VERA))).toContain(LOGO_IMAGE);
    const other = "changes-brand@example.com";
    const event = await makeEvent(other);
    await saveRow(other, { name: "First Studio", colour: GREEN });
    expect(await guestPage(event)).toContain("First Studio");
    await saveRow(other, { name: "Second & Co <b>" });
    const page = await guestPage(event);
    expect(page).toContain("Second &#38; Co &#60;b&#62;");
    for (const gone of ["First Studio", "Second & Co <b>", GREEN]) expect(page).not.toContain(gone);
  });

  it("offers the Book button only when it is on, under the brand's name and not an older one", async () => {
    expect(await guestPage(branded)).not.toContain('id="book-open"');
    const booking = await makeEvent(VERA, { booking_name: "Old Name", booking_shown: 1 });
    const page = await guestPage(booking);
    expect(page).toContain(`aria-label="Book ${NAME}"`);
    expect(page).not.toContain("Old Name");
  });

  it("gives a chat app the photographer's name and picture, also when a password hides the event", async () => {
    const page = await guestPage(branded);
    expect(page).toContain('property="og:title" content="Ana &#38; Theo"');
    expect(page).toContain(`content="Photos from ${NAME}"`);
    expect(page).toContain(`property="og:image" content="http://localhost:8787/brand-logos/${CARD}"`);
    const locked = await makeEvent(VERA, { password_hash: "00", password_salt: "00" });
    const prompt = await open(`/e/${locked.token}`);
    expect(prompt.status).toBe(401);
    expect(prompt.text).toContain(`/brand-logos/${CARD}`);
    expect(prompt.text).toContain(`--accent: ${GREEN};`);
  });

  it("carries the brand to the slideshow", async () => {
    const event = await makeEvent(VERA, { plan: "paid" });
    const { text } = await open(`/e/${event.token}/slideshow`);
    expect(text).toContain(`/brand-logos/${LOGO}`);
    expect(text).toContain(`Ana &#38; Theo · ${NAME}`);
  });
});

describe("an event whose photographer has no brand", () => {
  it("shows nothing of a brand, its own or another photographer's", async () => {
    const paid = await makeEvent(PLAIN, { plan: "paid" });
    const pages = [await guestPage(unbranded), (await open(`/e/${paid.token}/slideshow`)).text, (await open(`/host/events/${unbranded.id}/cards`, plain)).text];
    for (const page of pages) for (const mark of [NAME, GREEN, "brand-logos", "--brand-line:", "band-logo\"", "Your photographer", "Photos from"]) expect(page).not.toContain(mark);
    expect(pages[0]).toContain("<title>Ana &#38; Theo</title>");
    expect(pages[0]).toContain('content="Add your photos to Ana &#38; Theo"');
  });
});

describe("a company's event", () => {
  it("never wears the brand of the person who made it, paid or not", async () => {
    const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Brand Acme', ?) RETURNING id").bind(Date.now()).first<{ id: number }>();
    const theme = JSON.stringify({
      appName: "Acme Photos",
      colours: {
        light: { background: "#fffaf0", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
        dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
      },
      corners: "round",
      header: "rule",
      logo: null,
      privacyUrl: null,
      icon: null,
      preview: null,
    });
    await env.DB.batch([
      env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES (?, ?, 1)").bind(new URL(COMPANY_ORIGIN).hostname, site!.id),
      env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 1)").bind(site!.id, VERA),
      env.DB.prepare("INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (?, 1, ?, 1)").bind(site!.id, theme),
    ]);
    for (const plan of ["paid", "free"]) {
      const event = await makeEvent(VERA, { site_id: site!.id, plan });
      const pages = [await guestPage(event, COMPANY_ORIGIN), (await open(`/host/events/${event.id}/cards`, vera)).text, (await open(`/host/events/${event.id}/guest-page`, vera)).text];
      for (const page of pages) for (const mark of [NAME, GREEN, "brand-logos", "/host/brand"]) expect(page, plan).not.toContain(mark);
      expect(pages[0]?.includes("Acme Photos"), plan).toBe(plan === "paid");
    }
  });
});

describe("the print kit", () => {
  it("prints the logo and colour on white paper, or the name without a logo", async () => {
    for (const layout of ["a6", "tent", "a4"]) {
      const { text } = await open(`/host/events/${branded.id}/cards?layout=${layout}`, vera);
      expect(text, layout).toContain(`<img class="logo" src="/brand-logos/${LOGO}" width="300" height="80" alt="${NAME}"`);
      expect(text, layout).toContain(`border-top: 4cqw solid ${GREEN};`);
      expect(text, layout).toContain("background: #fff;");
    }
    await saveRow("no-logo@example.com", { name: "No Logo Studio" });
    const event = await makeEvent("no-logo@example.com");
    const { text } = await open(`/host/events/${event.id}/cards`, await signIn("no-logo@example.com"));
    expect(text).toContain('<span class="logo app-name brand-name">No Logo Studio</span>');
  });
});

describe("the Book button's settings", () => {
  it("keeps the name it was turned on with after the brand is removed, and asks for a name again", async () => {
    const email = "leaves-brand@example.com";
    const cookie = await signIn(email);
    await saveRow(email, { name: "Leaving Studio", colour: GREEN, website: "https://leaving.example.com/" });
    const event = await makeEvent(email);
    await send(`/host/events/${event.id}/booking`, cookie, { show: "1" });
    await send("/host/brand/remove", cookie);
    const page = await guestPage(event);
    expect(page).toContain("Leaving Studio");
    expect(page).toContain('id="book-open"');
    for (const mark of ["leaving.example.com", GREEN]) expect(page).not.toContain(mark);
    const settings = (await open(`/host/events/${event.id}/settings`, cookie)).text;
    expect(settings).toContain('name="booking_name" value="Leaving Studio"');
  });

  it("uses the brand's name without asking for it again", async () => {
    const event = await makeEvent(VERA);
    const page = (await open(`/host/events/${event.id}/settings`, vera)).text;
    expect(page).not.toContain('name="booking_name"');
    expect(page).toContain(`Guests see the name ${NAME}.`);
    expect((await send(`/host/events/${event.id}/booking`, vera, { show: "1" })).status).toBe(303);
    expect(await guestPage(event)).toContain(`aria-label="Book ${NAME}"`);
    expect((await open(`/host/events/${unbranded.id}/settings`, plain)).text).toContain('name="booking_name"');
  });
});

describe("our own invitation to create an event", () => {
  it("is on free events and gone from paid ones", async () => {
    expect(await guestPage(branded)).toContain(INVITATION);
    expect(await guestPage(unbranded)).toContain(INVITATION);
    for (const plan of ["paid", "guests_25", "guests_250"]) {
      const paid = await makeEvent(PLAIN, { plan });
      await addPhoto(paid.id);
      expect(await guestPage(paid), plan).not.toContain(INVITATION);
    }
  });
});

type Mail = { from: string; to: string | string[]; subject: string; html: string; text: string };

describe("emails about a branded event", () => {
  const now = Date.now();
  const sentMails = (spy: { mock: { calls: Parameters<typeof fetch>[] } }): Mail[] => spy.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
  const mockResend = () => vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}"));

  async function subscribe(eventId: number, email: string): Promise<void> {
    await env.DB.prepare("INSERT INTO digest_subscribers (event_id, email, token, created_at, last_sent_at) VALUES (?, ?, ?, 0, 0)").bind(eventId, email, crypto.randomUUID().replaceAll("-", "")).run();
  }

  function expectBrand(mail: Mail | undefined): void {
    expect(mail?.from).toContain(`${NAME} via ${APP_NAME} <`);
    expect(mail?.html).toContain(`src="http://localhost:8787/brand-logos/${LOGO}"`);
    expect(mail?.html).toContain(`background:${GREEN};color:#f8f8f8;`);
    expect(mail?.html).toContain(`Sent by ${NAME} via ${APP_NAME}.`);
  }

  it("wear the brand when they go to guests", async () => {
    const event = await makeEvent(VERA, { name: "Guest mail", plan: "paid", event_date: new Date(now - 4 * DAY).toISOString().slice(0, 10) });
    await addPhoto(event.id, now - 5 * DAY);
    await subscribe(event.id, "guest-of-vera@example.com");
    const sent = mockResend();
    await runDigests(env, now);
    await runRecaps(env, now);
    await exports.default.fetch(`${ORIGIN}/host/events/${event.id}/invites`, { method: "POST", headers: { cookie: vera, "content-type": "application/x-www-form-urlencoded" }, body: "email=invited%40example.com", redirect: "manual" });
    const mails = sentMails(sent).filter((mail) => mail.subject.includes("Guest mail"));
    expect(mails).toHaveLength(3);
    for (const mail of mails) expectBrand(mail);
  });

  it("keep our own address whatever is in the business name", () => {
    const brand = { name: 'Smith, Jones" <x@evil.example>', colour: null, website: null, logo: null };
    const company = guestEmailLook({ site_theme: null, site_origin: null, brand });
    const { from, html } = emailBody({ company, preheader: "Hi", paragraphs: ["Hi"], button: { label: "See the photos", url: `${ORIGIN}/e/x` } });
    expect(from).toBe(`"Smith, Jones\\" <x@evil.example> via ${APP_NAME}" <${FROM_ADDRESS}>`);
    expect(html).not.toContain("<x@evil.example>");
  });

  it("keep our look when they go to the photographer", async () => {
    const event = await makeEvent(VERA, { name: "Host mail", plan: "paid", event_date: new Date(now - 2 * DAY).toISOString().slice(0, 10), expires_at: now + 2 * DAY, created_at: now - 88 * DAY });
    await addPhoto(event.id, now - 2 * DAY);
    const sent = mockResend();
    await runExpiry(env, now);
    await runHostSummaries(env, now);
    const mails = sentMails(sent).filter((mail) => mail.subject.includes("Host mail"));
    expect(mails.length).toBeGreaterThanOrEqual(2);
    for (const mail of mails) {
      expect(mail.html).toContain(`Sent by ${APP_NAME}.`);
      for (const mark of [NAME, GREEN, "brand-logos"]) expect(mail.html + mail.from).not.toContain(mark);
    }
  });
});
