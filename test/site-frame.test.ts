import { exports } from "cloudflare:workers";
import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import { MARKETING_CSS } from "../src/pages/stylesheet";

const OUR_PAGES = ["/", "/pricing", "/organisers", "/feedback", "/privacy", "/terms"];
const HOST = "session=frame-session";

beforeAll(async () => {
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, 'frame@example.com', ?)").bind(await hashToken("frame-session"), Date.now() + 60_000).run();
});

async function pageAt(path: string, cookie = ""): Promise<string> {
  const response = await exports.default.fetch(`https://example.com${path}`, { headers: { cookie } });
  expect(response.status, path).toBe(200);
  return response.text();
}

type Link = { name: string; href: string; isCurrent: boolean };

function linksIn(page: string, nav: string): Link[] {
  const start = page.indexOf(`<nav aria-label="${nav}">`);
  expect(start, nav).toBeGreaterThan(0);
  const markup = page.slice(start, page.indexOf("</nav>", start));
  return [...markup.matchAll(/<a (?:class="[^"]*" )?href="([^"]*)"([^>]*)>([^<]*)</g)].map(([, href = "", rest = "", name = ""]) => ({ name, href, isCurrent: rest.includes('aria-current="page"') }));
}

const expected = (path: string, links: [string, string][]) => links.map(([name, href]) => ({ name, href, isCurrent: href === path }));

describe("the row at the top of our own pages", () => {
  it("has the same links on every page and marks the page open", async () => {
    for (const path of OUR_PAGES) {
      expect(linksIn(await pageAt(path), "Site"), path).toEqual(expected(path, [["How it works", "/#how"], ["Pricing", "/pricing"], ["Sign in", "/login"]]));
    }
    expect(await pageAt("/")).toContain('id="how"');
  });

  it("offers a signed-in host their events in place of signing in", async () => {
    for (const path of OUR_PAGES) expect(linksIn(await pageAt(path, HOST), "Site").at(-1), path).toEqual({ name: "Your events", href: "/host", isCurrent: false });
  });
});

describe("the footer of our own pages", () => {
  it("links the rest of the site, our address, privacy and terms from every page", async () => {
    const links: [string, string][] = [["Pricing", "/pricing"], ["For organisers", "/organisers"], ["Sample event", "/demo"], ["Feedback", "/feedback"], ["Contact", "mailto:hello@example.test"], ["Privacy", "/privacy"], ["Terms", "/terms"]];
    for (const path of OUR_PAGES) {
      const page = await pageAt(path);
      const marked = expected(["/pricing", "/organisers"].includes(path) ? path : "", links);
      expect(linksIn(page, "More"), path).toEqual(marked);
      expect(page, path).toContain("Looking for an event? Open your host’s link or QR code.");
    }
  });

  it("keeps every link in the header and footer at least 44px tall", () => {
    for (const nav of ["\\.brand nav a", ":is\\(\\.landing, \\.info\\) > footer nav a"]) expect(MARKETING_CSS).toMatch(new RegExp(`^${nav} \\{[^}]*min-height: 44px;`, "m"));
  });
});
