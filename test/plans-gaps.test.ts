import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../src/core/theme";
import { emailHostNearPhotoLimit } from "../src/features/plans/limits";
import { addEvent, addPhotos, chargeRefunded, checkoutDone, ORIGIN, packSession, quiet, sendWebhook, stripeSignature, stubStripe } from "./stripe-events";

const THEME = {
  appName: "Acme Photos",
  colours: {
    light: { background: "#fffaf0", text: "#1b1b1b", mutedText: "#555555", brand: "#0b3d91", onBrand: "#ffffff" },
    dark: { background: "#101820", text: "#f2f2f2", mutedText: "#b8b8b8", brand: "#ffcc00", onBrand: "#101820" },
  },
  corners: "round",
  header: "filled",
  logo: "acme-logo.png",
  privacyUrl: null,
  icon: null,
  preview: null,
  headingFont: null,
  bodyFont: null,
  headerImage: null,
} satisfies Theme;

let logs: ReturnType<typeof quiet>;
beforeEach(() => {
  logs = quiet();
});
afterEach(() => vi.restoreAllMocks());

describe("a webhook the app turns down tells Stripe why in plain text", () => {
  const refused = [
    { why: "a bad signature", status: 400, text: "Bad signature", body: checkoutDone(packSession("forged", "forged@example.com")), secret: "whsec_wrong" },
    { why: "a refund it can't look up", status: 500, text: "Refund lookup failed", body: chargeRefunded("not_looked_up") },
    { why: "a pack it doesn't sell", status: 500, text: "Unknown purchase", body: checkoutDone(packSession("unsold", "unsold@example.com", { metadata: { events: "1000" } })) },
  ];

  it.each(refused)("answers $status for $why", async ({ status, text, body, secret }) => {
    stubStripe({ lookup: () => Response.json({}, { status: 500 }) });
    const res = await exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": await stripeSignature(body, secret) }, body });
    expect(res.status).toBe(status);
    expect(res.headers.get("content-type")).toBe("text/plain");
    expect(await res.text()).toBe(text);
  });
});

it("logs how many unused events a pack's refund removed", async () => {
  stubStripe();
  await sendWebhook(checkoutDone(packSession("logged", "logged@example.com")));
  await sendWebhook(chargeRefunded("logged"));
  expect(logs.log.mock.calls).toEqual([["refund of cs_logged removed 5 unused credits"]]);
});

it("sends a company's near-full email in its own look, with its logo from its own address", async () => {
  const email = "host@acme.test";
  const site = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', 1) RETURNING id").first<{ id: number }>();
  await env.DB.prepare("INSERT INTO site_hostnames (hostname, site_id, is_primary) VALUES ('photos.acme.test', ?, 1)").bind(site!.id).run();
  await env.DB.prepare("INSERT INTO site_themes (site_id, version, theme, created_at) VALUES (?, 1, ?, 1)").bind(site!.id, JSON.stringify(THEME)).run();
  await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 1)").bind(site!.id, email).run();
  const { id } = await addEvent(email, { plan: "paid", site_id: site!.id });
  await addPhotos(id, 4_000);
  const resend = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ id: "email" }));

  await emailHostNearPhotoLimit(env, id, "paid");

  const mail = JSON.parse(String(resend.mock.calls[0]![1]!.body)) as { html: string };
  expect(mail.html).toContain("https://photos.acme.test/theme/acme-logo.png");
  expect(mail.html).toContain("#0b3d91");
});
