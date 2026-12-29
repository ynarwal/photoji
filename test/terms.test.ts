import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { FREE_PHOTOS } from "../src/features/plans";
import { PRIVACY_CONTACT } from "../src/pages/privacy";
import { MARKETING_CSS } from "../src/pages/stylesheet";

describe("terms page", () => {
  it("is public and states the rules", async () => {
    const res = await exports.default.fetch("https://example.com/terms");
    expect(res.status).toBe(200);
    const page = await res.text();
    const phrases = ["Last updated", "offered as is", "responsible for who they share the link with", "illegal content", "against their will", "delete anything in their event", "expires"];
    for (const phrase of phrases) {
      expect(page).toContain(phrase);
    }
  });

  it("says when hosts pay, how refunds work and how to get in touch", async () => {
    const page = await (await exports.default.fetch("https://example.com/terms")).text();
    expect(page).not.toContain("is free and");
    expect(page).toContain(`An event is free for up to ${FREE_PHOTOS} photos.`);
    expect(page).toContain("Payments go through Stripe");
    expect(page).toContain("Within 14 days of paying");
    expect(page).toContain("None of this limits the rights you have by law.");
    expect(page).toContain(`<a href="mailto:${PRIVACY_CONTACT}">${PRIVACY_CONTACT}</a>`);
  });

  it("says the host can limit what the event link lets people do", async () => {
    const page = await (await exports.default.fetch("https://example.com/terms")).text();
    expect(page).toContain("Anyone with the event link can view and add photos, unless the host limits who can get in or who can add.");
  });

  it("is linked from the landing footer", async () => {
    const page = await (await exports.default.fetch("https://example.com/")).text();
    expect(page).toContain('<a href="/terms">Terms</a>');
  });
});

describe("privacy and terms footers", () => {
  it("link to each other", async () => {
    const privacy = await (await exports.default.fetch("https://example.com/privacy")).text();
    const terms = await (await exports.default.fetch("https://example.com/terms")).text();
    expect(privacy).toMatch(/<footer class="on-black">[\s\S]*<a href="\/terms">Terms<\/a>[\s\S]*<\/footer>/);
    expect(terms).toMatch(/<footer class="on-black">[\s\S]*<a href="\/privacy">Privacy<\/a>[\s\S]*<\/footer>/);
  });

  it("give each link a 44px tap target", async () => {
    for (const path of ["/privacy", "/terms"]) {
      const page = await (await exports.default.fetch(`https://example.com${path}`)).text();
      expect(page, path).toMatch(/<body class="info">[\s\S]*<\/main><footer class="on-black">[\s\S]*<\/footer><\/body>/);
    }
    expect(MARKETING_CSS).toMatch(/:is\(\.landing, \.info\) > footer nav a \{[^}]*min-height: 44px;/);
  });
});
