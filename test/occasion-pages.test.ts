import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

const ORIGIN = "https://example.com";
const OCCASION_PATHS = ["/weddings", "/birthdays", "/races", "/conferences", "/trips", "/work-events", "/street-parties"];

const open = (path: string) => exports.default.fetch(`${ORIGIN}${path}`, { redirect: "manual" });

it("sends the old page for each kind of event to the home page for good", async () => {
  for (const path of OCCASION_PATHS) {
    const response = await open(path);
    expect(response.status, path).toBe(301);
    expect(response.headers.get("location"), path).toBe("/");
  }
});

it("shows the home page for an old link to a kind of event", async () => {
  const response = await open("/?for=trip");
  expect(response.status).toBe(200);
  expect(await response.text()).toContain(`<link rel="canonical" href="${ORIGIN}/">`);
});

it("leaves the old pages out of the sitemap, and lets search engines find that they moved", async () => {
  const [sitemap, robots] = await Promise.all(["/sitemap.xml", "/robots.txt"].map(async (path) => (await open(path)).text()));
  for (const path of OCCASION_PATHS) {
    expect(sitemap).not.toContain(path);
    expect(robots).toContain(`Allow: ${path}$`);
  }
});
