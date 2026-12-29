import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { CLIENT_SCRIPTS } from "../src/core/client-scripts.generated";
import { FACES_TAB_CSS } from "../src/features/faces/found-styles";
import { LOOKING_CSS } from "../src/features/faces/looking-styles";
import { stylesheet } from "../src/pages/stylesheet";

const TOKEN = "f0".repeat(16);
let page = "";

beforeAll(async () => {
  const event = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, just_me, faces_enabled) VALUES ('found@example.com', 'Lina and Omar', '2026-06-01', ?, ?, 1, 1) RETURNING id",
  )
    .bind(TOKEN, Date.now())
    .first<{ id: number }>();
  for (let n = 0; n < 3; n++) {
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, 'Vera', 'image/jpeg', ?, 1)")
      .bind(crypto.randomUUID(), event!.id, Date.now() + n)
      .run();
  }
  page = await (await exports.default.fetch(`https://example.com/e/${TOKEN}`, { headers: { cookie: "guest_name=Bob" } })).text();
});

const partOf = (start: string, end: string) => page.slice(page.indexOf(start), page.indexOf(end, page.indexOf(start)));

describe("the moment a guest's photos are found", () => {
  it("says so in the page's own words, above the count, once there are photos to show", () => {
    const results = partOf('<div id="found-results"', 'id="found-grid"');
    expect(results).toMatch(/<p id="found-here" hidden(="")?>\s*There <span class="you">you<svg class="loop"/);
    expect(results.indexOf('id="found-here"')).toBeLessThan(results.indexOf('id="found-title"'));
  });

  it("shows the guest their selfie while the phone looks, and only their own phone has the picture", () => {
    const looking = partOf('<div id="looking"', "</dialog>");
    expect(looking).toContain('<img id="looking-selfie" alt="" decoding="async"');
    expect(looking).toContain("Looking for you…");
    expect(looking.match(/<img[^>]*>/)![0]).not.toContain("src");
  });

  it("says the selfie stays on the phone before the button that opens the camera", () => {
    const start = partOf('<div id="found-start"', 'id="found-results"');
    expect(start.indexOf("The selfie never leaves your phone.")).toBeGreaterThan(-1);
    expect(start.indexOf("The selfie never leaves your phone.")).toBeLessThan(start.indexOf('id="found-begin"'));
    const sheet = partOf('<dialog id="selfie-sheet"', "</dialog>");
    expect(sheet.indexOf("Your selfie isn’t uploaded or shared.")).toBeGreaterThan(-1);
    expect(sheet.indexOf("Your selfie isn’t uploaded or shared.")).toBeLessThan(sheet.indexOf('id="selfie-take"'));
  });

  it("treats finding nothing as a normal result, with another selfie and all the photos on offer", () => {
    const none = partOf('<div id="found-none"', 'class="may-miss"');
    expect(none).toContain("You may still be in some. The search misses people");
    expect(none).toMatch(/id="found-retry">\s*Try another selfie/);
    expect(none).toMatch(/data-gallery[^>]*>\s*Browse the gallery/);
  });
});

describe("the loop on a guest's page", () => {
  it("goes round the selfie and the heading, and never on a photo", () => {
    expect(page.match(/<svg class="loop"/g)).toHaveLength(2);
    const photos = page.match(/<figure[\s\S]*?<\/figure>/g)!;
    expect(photos).toHaveLength(3);
    for (const photo of photos) expect(photo).not.toContain('class="loop"');
    for (const css of [FACES_TAB_CSS, LOOKING_CSS]) expect(css).not.toMatch(/figure[^{]*\.loop|\.loop[^{]*figure/);
  });

  it("is Photoji yellow unless a company sets its own colour for it", () => {
    expect(stylesheet().css).toContain(".loop path { fill: none; stroke: var(--loop, var(--yellow)); stroke-linecap: round; stroke-linejoin: round;");
  });

  it("is already drawn for guests who asked for less motion, and never moves", () => {
    expect(FACES_TAB_CSS).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^\n]*\.draws \.loop path \{ animation: none; \}/);
    expect(LOOKING_CSS).toContain("@media (prefers-reduced-motion: reduce) { #looking .loop path { animation: none; stroke-dashoffset: 0.08; } }");
    const moves = LOOKING_CSS.slice(LOOKING_CSS.indexOf("@media (prefers-reduced-motion: no-preference)"));
    expect(moves).toContain("view-transition-name: found-you;");
    expect(LOOKING_CSS.indexOf("view-transition-name")).toBeGreaterThan(LOOKING_CSS.indexOf("@media (prefers-reduced-motion: no-preference)"));
  });

  it("comes to the selfie with the tab's script, so neither the page nor the shared stylesheet waits for its styles", () => {
    expect(CLIENT_SCRIPTS["photos-im-in"]!.code).toContain("@keyframes loop-looks");
    expect(page).not.toContain("@keyframes loop-looks");
    expect(stylesheet().css).not.toContain("@keyframes loop-looks");
  });
});
