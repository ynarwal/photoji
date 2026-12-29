import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { CURRENCIES, eventPrice, type Currency } from "../src/features/plans/prices";
import { HERS } from "../src/drawn/contact-sheet";
import { landingPage } from "../src/pages/landing";
import { MARKETING_CSS } from "../src/pages/stylesheet";
import { addEvent, pageText, signIn } from "./stripe-events";

const ORIGIN = "https://photos.example.com";
const page = landingPage(false, ORIGIN);

const tag = (html: string, pattern: RegExp) => pattern.exec(html)?.[1] ?? "";
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const headings = (html: string, level: string) => [...html.matchAll(new RegExp(`<h${level}[^>]*>(.*?)</h${level}>`, "gs"))].map(([, text = ""]) => plain(text));
const pricesOn = (html: string) => [...html.matchAll(/<p class="plan-price">([^<]*)<\/p>/g)].map(([, price]) => price);

function section(name: string): string {
  const start = page.search(new RegExp(`<section class="${name} `));
  expect(start, name).toBeGreaterThan(0);
  return page.slice(start, page.indexOf("</section>", start));
}

describe("what the home page says", () => {
  it("tells event photographers what it does, in the page, to search engines and in link previews", () => {
    const title = "Photoji: photo delivery for event photographers";
    const description = tag(page, /<meta name="description" content="([^"]*)">/);
    expect(tag(page, /<title>([^<]*)<\/title>/)).toBe(title);
    expect(tag(page, /<meta property="og:title" content="([^"]*)">/)).toBe(title);
    expect(tag(page, /<meta property="og:description" content="([^"]*)">/)).toBe(description);
    expect(description).toContain("Free for up to 200 photos.");
    expect(description.length).toBeGreaterThan(120);
    expect(description.length).toBeLessThan(180);
    expect(page).toContain(`<link rel="canonical" href="${ORIGIN}/">`);
    expect(headings(page, "1")).toEqual(["There you are."]);
    expect(plain(section("hero"))).toContain("Photo delivery for event photographers.");
  });

  it("has a real heading for each section, in order, with the steps under theirs", () => {
    expect(headings(page.slice(0, page.indexOf("</main>")), "2")).toEqual([
      "You took 1,284 photos. She’s in nine.",
      "It’s your gallery. We just open the door.",
      "Their selfie never leaves their phone.",
      "One event. One price.",
      "Who’s in your next one?",
    ]);
    expect(headings(section("sheet"), "3")).toEqual(["Drop in the folder", "Put out the code", "They find themselves"]);
  });

  it("uses the request's address for its canonical link", async () => {
    expect(await (await exports.default.fetch("https://example.com/?x=1")).text()).toContain('<link rel="canonical" href="https://example.com/">');
  });
});

describe("where the home page leads", () => {
  const starts = (html: string) => [...html.matchAll(/<a class="cta[^"]*" href="([^"]+)">([^<]+)<\/a>/g)].map(([, href, label]) => [label, href]);

  it("starts an event from the top, both prices and the end, after signing in if needed", () => {
    for (const [isHost, href] of [[false, "/login?next=/host/new"], [true, "/host/new"]] as const) {
      expect(starts(landingPage(isHost))).toEqual([["Create an event", href], ["Start free", href], ["Create an event", href], ["Create an event", href]]);
    }
    expect(page).toContain('<dialog id="signin-sheet"');
    expect(landingPage(true)).not.toContain('<dialog id="signin-sheet"');
  });

  it("links the full price list and what we store", () => {
    expect(section("price")).toContain('<a class="more" href="/pricing">See what’s included</a>');
    expect(section("promise")).toContain('<a class="more" href="/privacy">What we store, and what we can’t see</a>');
  });
});

describe("the prices on the home page", () => {
  it("come from the price list, in each currency", () => {
    for (const currency of CURRENCIES) expect(pricesOn(landingPage(false, ORIGIN, currency))).toEqual(["Free", eventPrice(currency)]);
  });

  it("match the pricing page and what a host is asked to pay, wherever the visitor is", async () => {
    const countries: [string, Currency][] = [["US", "usd"], ["GB", "gbp"], ["DE", "eur"], ["AU", "aud"]];
    for (const [country, currency] of countries) {
      const price = eventPrice(currency);
      expect(pricesOn(await pageText("/", "", country)), country).toEqual(["Free", price]);
      expect(pricesOn(await pageText("/pricing", "", country)), country).toEqual(["Free", price]);
      const email = `landing-price-${country}@example.com`;
      expect(await pageText(`/host/events/${(await addEvent(email)).id}`, await signIn(email), country), country).toContain(`Pay ${price}`);
    }
  });
});

describe("the pictures on the home page", () => {
  it("circle her in nine frames of the contact sheet, as the heading says", () => {
    const frames = [...section("sheet").matchAll(/<div class="frame( hers)?"[^>]*>(.*?)<\/div>/gs)].map(([, isHers, inside = ""]) => ({ isHers: Boolean(isHers), hasLoop: inside.includes('class="loop"') }));
    expect(frames).toHaveLength(40);
    expect(frames.flatMap(({ isHers }, i) => (isHers ? [i] : []))).toEqual(HERS);
    expect(HERS).toHaveLength(9);
    for (const { isHers, hasLoop } of frames) expect(hasLoop).toBe(isHers);
    expect(section("sheet")).toContain('<p class="example">An example: 40 frames from one wedding.</p>');
  });

  it("use the loop only around someone found", () => {
    const loops = (html: string) => html.match(/<svg class="loop"/g)?.length ?? 0;
    expect([section("hero"), section("sheet"), section("gallery")].map(loops)).toEqual([1, 9, 2]);
    expect(loops(page)).toBe(12);
  });

  it("are skipped by screen readers, with words in their place", () => {
    for (const picture of ['<div class="frames"', '<div class="phone"', '<div class="crowd"', '<svg class="loop"']) {
      const uses = page.split(picture).slice(1).map((rest) => rest.slice(0, rest.indexOf(">")));
      expect(uses.length, picture).toBeGreaterThan(0);
      for (const attributes of uses) expect(attributes, picture).toContain('aria-hidden="true"');
    }
    for (const [image] of page.matchAll(/<img [^>]*>/g)) expect(image).toContain('alt=""');
    expect(section("gallery")).toMatch(/<p class="visually-hidden">Three phones, as an example\. .*There you are\. You’re in 9 photos\.<\/p>/);
  });

  it("load after the text, so the headline never waits for them", () => {
    const images = [...page.matchAll(/<img [^>]*>/g)].map(([image]) => image);
    expect(images).toHaveLength(4);
    for (const image of images) expect(image).toContain('loading="lazy"');
    expect(page.match(/<link rel="preload"[^>]*>/g)?.map((link) => tag(link, /href="([^"]+)"/))).toEqual(["/fonts/bricolage-grotesque-700.woff2", "/fonts/albert-sans-variable.woff2"]);
  });

  it("show the finished loops without a script or with reduced motion", () => {
    expect(page).not.toMatch(/<[^>]+class="[^"]*\blooking\b/);
    expect(page).toContain('matchMedia("(prefers-reduced-motion: reduce)").matches');
    const [still = "", ...moving] = MARKETING_CSS.split("@media (prefers-reduced-motion: no-preference) {");
    expect(moving.join("")).toContain(".frames.looking .loop path { stroke-dashoffset:");
    expect(moving.join("")).toContain(".hero .loop path { animation: find-her");
    expect(still).not.toContain("stroke-dashoffset");
  });
});

it("keeps our yellow, black and white in dark mode, and leaves the app to follow the device", () => {
  expect(MARKETING_CSS).toContain(":root:has(body.landing) { color-scheme: light; background: var(--yellow); }");
  expect(MARKETING_CSS).toMatch(/^body\.landing \{ color-scheme: light; --mark: var\(--fg\); --bg: #f8f8f8;/m);
  expect(MARKETING_CSS).not.toContain("prefers-color-scheme");
  expect(page).toContain('<meta name="theme-color" content="#ffc81a">');
});
