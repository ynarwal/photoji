import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { brandColours } from "../src/core/brand";
import { PAID_KEPT_DAYS } from "../src/core/kept-days";
import { hashToken } from "../src/core/host-session";
import { SHARE_ORIGIN } from "../src/core/html";
import { placeOf } from "../src/drawn/crowd";
import { drawingUrl } from "../src/drawn/files";
import { packCost, PACK_COUNTS } from "../src/features/plans/packs";
import { price, REFUND_DAYS, type Currency } from "../src/features/plans/prices";
import { PRIVACY_CONTACT } from "../src/pages/privacy";

const HOST = "session=organiser-session";

async function pageFrom(country: "US" | "DE" | "GB" | "AU" = "US", cookie = ""): Promise<string> {
  const cf: CfProperties = { country };
  const response = await exports.default.fetch(new Request("https://example.com/organisers", { headers: { cookie }, cf }));
  expect(response.status).toBe(200);
  return response.text();
}

function sectionOf(page: string, name: string): string {
  const start = page.search(new RegExp(`<section class="${name}[ "]`));
  expect(start, name).toBeGreaterThan(0);
  return page.slice(start, page.indexOf("</section>", start));
}

const wordsOf = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

async function signIn() {
  await env.DB.prepare("INSERT OR REPLACE INTO sessions (token_hash, email, expires_at) VALUES (?, 'organiser@example.com', ?)").bind(await hashToken("organiser-session"), Date.now() + 60_000).run();
}

describe("packs on the organisers page", () => {
  it.each<["US" | "DE" | "GB" | "AU", Currency]>([["US", "usd"], ["DE", "eur"], ["GB", "gbp"], ["AU", "aud"]])("prices every pack from %s as the packs page does", async (country, currency) => {
    const packs = wordsOf(sectionOf(await pageFrom(country), "packs"));
    for (const events of PACK_COUNTS) {
      const { each, total, saved } = packCost(events, currency);
      expect(packs).toContain(`${price(total, currency)} once. That’s ${price(each, currency)} an event, and you save ${price(saved, currency)}.`);
    }
  });

  it("starts at five events", async () => {
    expect(sectionOf(await pageFrom(), "packs")).toMatch(/<input type="radio" name="events" value="5" checked/);
  });

  it("sends a visitor's choice through sign-in, and a signed-in host straight to payment", async () => {
    expect(sectionOf(await pageFrom(), "packs")).toContain('<form method="get" action="/host/packs" class="picker">');
    await signIn();
    const packs = sectionOf(await pageFrom("GB", HOST), "packs");
    expect(packs).toContain('<form method="post" action="/host/packs" class="picker">');
    expect(packs).toContain('<input type="hidden" name="currency" value="gbp"');
  });

  it("says how long a paid event is kept, as the event itself does", async () => {
    expect(PAID_KEPT_DAYS).toBe(90);
    expect(wordsOf(sectionOf(await pageFrom(), "packs"))).toContain("Each has room for 5,000 photos and every paid feature, and is kept for 90 days after its last day.");
  });

  it("says when a pack can be refunded and that it never expires", async () => {
    expect(wordsOf(sectionOf(await pageFrom(), "packs"))).toContain(`Unused events never expire. Changed your mind? Get a full refund within ${REFUND_DAYS} days if you haven’t used any.`);
  });
});

describe("the reader's own name on the organisers page", () => {
  it("puts no price or link in the section, since the brand page comes with every account", async () => {
    const company = sectionOf(await pageFrom(), "company");
    expect(wordsOf(company)).toContain("Put your name on it.");
    expect(wordsOf(company)).not.toMatch(/[$€£]\s?\d|free|paid/i);
    expect(company).not.toContain("<a ");
    await signIn();
    expect((await exports.default.fetch("https://example.com/host/brand", { headers: { cookie: HOST }, redirect: "manual" })).status).toBe(200);
  });

  it("tries on made-up organisers only, each with a rule that shows its name and colour without a script", async () => {
    const page = await pageFrom();
    const company = sectionOf(page, "company");
    const looks = [...company.matchAll(/name="look" value="(\w+)"/g)].map(([, id]) => id);
    expect(looks).toHaveLength(3);
    for (const id of looks) {
      expect(page).toContain(`.company:has(input[value="${id}"]:checked) .worn.of-${id} { display: inline; }`);
      expect(page).toMatch(new RegExp(`\\.company:has\\(input\\[value="${id}"\\]:checked\\) \\.company-phone \\{ --worn: #[0-9a-f]{6}; \\}`));
      expect(company).toMatch(new RegExp(`<b class="worn of-${id}">[\\w ]+</b>`));
    }
    expect(company.match(/ checked/g)).toHaveLength(1);
    expect(company).not.toContain("data-nearby-script");
  });

  it("shows only colours a gallery would keep as they are, on a light screen", async () => {
    const page = await pageFrom();
    const colours = [...page.matchAll(/--worn: (#[0-9a-f]{6});/g)].map(([, colour = ""]) => colour);
    expect(colours).toHaveLength(3);
    for (const colour of colours) expect(brandColours(colour).light.brand).toBe(colour);
  });
});

describe("the crowd on the organisers page", () => {
  it("has a loop round one person for each phone, each somebody else, and is drawn without a script", async () => {
    const top = sectionOf(await pageFrom(), "org-top");
    const loops = [...top.matchAll(/<svg class="loop"[^>]*>.*?<\/svg>/g)].map(([loop]) => loop);
    expect(new Set(loops).size).toBe(5);
    expect(loops).toHaveLength(top.match(/<p class="there">There you are\.<\/p>/g)?.length ?? 0);
    expect(top).toContain(`<img src="${drawingUrl("crowd")}" alt="" width="2000" height="640" loading="lazy"`);
    expect(top).not.toContain("data-nearby-script");
  });

  it("draws each loop round that person's face", async () => {
    const top = sectionOf(await pageFrom(), "org-top");
    const [first = ""] = [...top.matchAll(/<svg class="loop".*? d="([^"]+)"/g)].map(([, path]) => path);
    const points = [...first.matchAll(/([\d.]+)\s+([\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
    const middleOf = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
    const { x, y } = placeOf(1, 2);
    expect(Math.abs(middleOf(points.map((point) => point.x)) - x)).toBeLessThan(10);
    expect(Math.abs(middleOf(points.map((point) => point.y)) - y)).toBeLessThan(10);
    expect(() => placeOf(1, 99)).toThrow("Nobody stands in row 1, seat 99");
  });
});

it("sends a visitor who wants an event through sign-in, and a signed-in host straight to the form", async () => {
  expect((await pageFrom()).match(/<a class="cta" href="\/login\?next=\/host\/new">Create an event<\/a>/g)).toHaveLength(2);
  await signIn();
  expect((await pageFrom("US", HOST)).match(/<a class="cta" href="\/host\/new">Create an event<\/a>/g)).toHaveLength(2);
});

it("asks for questions by email at the end, and for nothing else", async () => {
  const page = await pageFrom();
  const start = sectionOf(page, "start");
  expect(start).toContain(`<a class="more" href="mailto:${PRIVACY_CONTACT}?subject=A%20question%20about%20our%20event">Ask us a question</a>`);
  expect(page.match(/href="mailto:[^"]+\?subject=/g)).toHaveLength(1);
});

it("has its own title, description, address and link preview", async () => {
  const page = await pageFrom();
  const title = "For conferences, venues and event companies: Photoji";
  expect(page).toContain(`<title>${title}</title>`);
  expect(page).toContain('<meta name="description" content="One link to your photographer’s photos. Everyone who came takes a selfie and sees the photos they’re in, with no app. Buy 3 or more events at once and save 30% to 50%.">');
  expect(page).toContain(`<link rel="canonical" href="${SHARE_ORIGIN}/organisers">`);
  expect(page).toContain(`<meta property="og:title" content="${title}">`);
  expect([...page.matchAll(/<h1[ >]/g)]).toHaveLength(1);
});
