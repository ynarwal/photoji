import { describe, expect, it } from "vitest";
import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import worker from "../src/index";

describe("home page", () => {
  it("serves the landing page as HTML", async () => {
    const response = await exports.default.fetch("https://example.com/");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    const page = await response.text();
    expect(page).toContain("<h1>There you are.</h1>");
    expect(page).toContain('<a class="cta" href="/login?next=/host/new">Create an event</a>');
    expect(page).toContain("<title>Photoji: photo delivery for event photographers</title>");
    expect(page).toContain('<meta name="description"');
  });

  it("sends a signed-in host to their events", async () => {
    const token = "landing-host-token";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
      .bind(hash, "landing@example.com", Date.now() + 3600_000)
      .run();
    const response = await exports.default.fetch("https://example.com/", { headers: { cookie: `session=${token}` } });
    const page = await response.text();
    expect(page).toContain('<a class="cta" href="/host/new">Create an event</a>');
    expect(page).toContain('<a href="/host">Your events</a>');
    expect(page).not.toContain('href="/login"');
    expect(page).not.toContain("Sign in");
  });
});

describe("health check", () => {
  it("returns ok JSON at /health", async () => {
    const response = await exports.default.fetch("https://example.com/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", version: "dev", nightly_finished_at: expect.any(Number), payments_configured: true, email_configured: true });
  });

  it("says which of payments and email are not set up, without showing a secret", async () => {
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
    const health = async (changed: Record<string, string | undefined>) => {
      const response = await worker.fetch(new Request("https://example.com/health"), { ...env, ...changed } as unknown as Env, ctx);
      return { text: await response.clone().text(), ...(await response.json<{ payments_configured: boolean; email_configured: boolean }>()) };
    };

    expect(await health({ STRIPE_WEBHOOK_SECRET: undefined })).toMatchObject({ payments_configured: false, email_configured: true });
    expect(await health({ STRIPE_SECRET_KEY: "" })).toMatchObject({ payments_configured: false, email_configured: true });
    expect(await health({ RESEND_API_KEY: "" })).toMatchObject({ payments_configured: true, email_configured: false });
    const { text } = await health({});
    expect(text).not.toContain(env.STRIPE_SECRET_KEY);
    expect(text).not.toContain(env.STRIPE_WEBHOOK_SECRET);
    expect(text).not.toContain(env.RESEND_API_KEY);
  });

  it("keeps serving the landing page on other paths", async () => {
    const response = await exports.default.fetch("https://example.com/healthz");

    expect(response.headers.get("content-type")).toContain("text/html");
  });
});
