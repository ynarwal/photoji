import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { eventGate } from "../src/core/access";
import type { AppEnv } from "../src/core/feature";

const ORIGIN = "https://example.com";
const HOST = "gate-host@example.com";
let sessionCount = 0;

async function hash(token: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hostCookie() {
  const token = `tok-gate-${++sessionCount}-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)")
    .bind(await hash(token), HOST, Date.now() + 3600_000)
    .run();
  return `session=${token}`;
}

async function makeEvent(plan = "before_pricing") {
  const token = crypto.randomUUID().replace(/-/g, "");
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Gate party', '2026-06-01', ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST, token, Date.now(), Date.now() + 90 * 86400_000, plan)
    .first<{ id: number }>();
  const photo = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Ann', 'image/jpeg', ?)")
    .bind(photo, row!.id, Date.now())
    .run();
  return { id: row!.id, token, photo };
}

async function protect(id: number) {
  const res = await exports.default.fetch(`${ORIGIN}/host/events/${id}/password`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie: await hostCookie(), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ protect: "1", password: "open-sesame" }),
  });
  expect(res.status).toBe(303);
}

async function inviteOnly(id: number) {
  const invite = crypto.randomUUID().replace(/-/g, "");
  await env.DB.prepare("UPDATE events SET invite_only = 1 WHERE id = ?").bind(id).run();
  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, 'guest@example.com', ?, ?)").bind(id, invite, Date.now()).run();
  return `invite=${invite}`;
}

function call(method: string, path: string, cookie = "guest_name=Bob", init: RequestInit = {}) {
  const body = method === "POST" ? JSON.stringify({ body: "Hello" }) : null;
  return exports.default.fetch(`${ORIGIN}${path}`, { method, body, redirect: "manual", headers: { cookie, "content-type": "application/json" }, ...init });
}

function albumAndPhotoPaths(token: string, photo: string) {
  return [
    ["GET", `/e/${token}/albums`],
    ["POST", `/e/${token}/albums`],
    ["GET", `/e/${token}/slideshow/photos`],
    ["GET", `/e/${token}/photos/${photo}/comments`],
    ["POST", `/e/${token}/photos/${photo}/comments`],
    ["POST", `/e/${token}/photos/${photo}/delete`],
  ];
}

const encode = (token: string) => [...token].map((ch) => `%${ch.charCodeAt(0).toString(16)}`).join("");

describe("the sample event", () => {
  it("answers its own paths, so the event features never see the token demo", async () => {
    for (const [method, path] of albumAndPhotoPaths("demo", "aaaaaaaa-0000-0000-0000-000000000001")) {
      const res = await call(method!, path!);
      expect(res.status, `${method} ${path}`).toBe(404);
      expect(res.headers.get("content-type"), `${method} ${path}`).toBe("text/html; charset=utf-8");
    }
    expect((await call("GET", "/e/demo/photos.zip")).headers.get("content-type")).toBe("application/zip");
  });
});

describe("the event gate", () => {
  it("reads the token from the path as sent, so an encoded link never slips past the invite or password check", async () => {
    const invited = await makeEvent();
    await inviteOnly(invited.id);
    const locked = await makeEvent();
    await protect(locked.id);
    const open = await makeEvent();
    for (const event of [invited, locked, open]) {
      for (const [method, path] of albumAndPhotoPaths(encode(event.token), event.photo)) {
        const res = await call(method!, path!, await hostCookie());
        expect(res.status, `${method} ${path}`).toBe(404);
      }
    }
    expect((await call("GET", `/e/${invited.token}/albums`)).status).toBe(404);
    expect((await call("GET", `/e/${locked.token}/albums`)).status).toBe(401);
    expect((await call("GET", `/e/${open.token}/albums`)).status).toBe(200);
  });

  it("answers 404 to an encoded path once the gates pass, as only the path as sent matched before", async () => {
    const open = await makeEvent();
    const host = await hostCookie();
    const paths = [`/e/${open.token}/%61lbums`, `/e/${open.token}/photos%2Ezip`, `/e/${open.token}/photos/%${open.photo.charCodeAt(0).toString(16)}${open.photo.slice(1)}/comments`];
    for (const path of paths) {
      const res = await call("GET", path, host);
      expect(res.status, path).toBe(404);
    }
    expect((await call("POST", `/e/${open.token}/photos/${open.photo}/c%6fmments`)).status).toBe(404);

    const locked = await makeEvent();
    await protect(locked.id);
    expect((await call("GET", `/e/${locked.token}/%61lbums`)).status).toBe(401);
  });

  it("lets the invite check refuse before the password check", async () => {
    const { id, token } = await makeEvent();
    await protect(id);
    const invite = await inviteOnly(id);

    const uninvited = await call("GET", `/e/${token}/albums`);
    expect(uninvited.status).toBe(404);
    const invitedOnly = await call("GET", `/e/${token}/albums`, `guest_name=Bob; ${invite}`);
    expect(invitedOnly.status).toBe(401);
    expect(await invitedOnly.text()).toBe("Password required.");
    expect((await call("GET", `/e/${token}/albums`, await hostCookie())).status).toBe(200);
  });

  it("answers HEAD with 404 once the gates pass, as the routes only answer GET", async () => {
    const open = await makeEvent();
    const host = await hostCookie();
    for (const path of [`/e/${open.token}/albums`, `/e/${open.token}/photos.zip`, `/e/${open.token}/photos/${open.photo}/comments`]) {
      const res = await call("HEAD", path, host);
      expect(res.status, path).toBe(404);
    }

    const locked = await makeEvent();
    await protect(locked.id);
    expect((await call("HEAD", `/e/${locked.token}/albums`)).status).toBe(401);
  });

  it("can leave out the password check but keep the invite check, as the manifest needs", async () => {
    const routes = new Hono<AppEnv>();
    routes.get("/e/:token/name", eventGate({ password: false }), (c) => c.text(c.var.event.name));
    const fetchName = (token: string, cookie = "") => routes.request(`${ORIGIN}/e/${token}/name`, { headers: { cookie } }, env);

    const locked = await makeEvent();
    await protect(locked.id);
    const unlocked = await fetchName(locked.token);
    expect(unlocked.status).toBe(200);
    expect(await unlocked.text()).toBe("Gate party");

    const invited = await makeEvent();
    const invite = await inviteOnly(invited.id);
    expect((await fetchName(invited.token)).status).toBe(404);
    expect((await fetchName(invited.token, invite)).status).toBe(200);
  });
});

describe("the paid-plan check", () => {
  it("comes after the password check", async () => {
    const { id, token } = await makeEvent();
    await protect(id);
    await env.DB.prepare("UPDATE events SET plan = 'free' WHERE id = ?").bind(id).run();

    expect((await call("GET", `/e/${token}/slideshow`)).status).toBe(401);
    expect((await call("GET", `/e/${token}/slideshow`, await hostCookie())).status).toBe(404);
  });

  it("refuses only the slideshow on a free event, and leaves its photos open", async () => {
    const { token, photo } = await makeEvent("free");
    const host = await hostCookie();
    expect((await call("GET", `/e/${token}/slideshow`, host)).status).toBe(404);
    expect((await call("GET", `/e/${token}/slideshow/photos`, host)).status).toBe(200);
    expect((await call("GET", `/e/${token}/albums`, host)).status).toBe(200);
    expect((await call("GET", `/e/${token}/photos/${photo}/comments`, host)).status).toBe(200);
  });
});

function signUp(method: string, path: string, cookie = "guest_name=Bob") {
  const body = method === "POST" ? JSON.stringify({ email: "pin@example.com" }) : null;
  return call(method, path, cookie, { body });
}

async function subscriberCount(id: number) {
  const subscribers = await env.DB.prepare("SELECT email FROM digest_subscribers WHERE event_id = ?").bind(id).all();
  return subscribers.results.length;
}

describe("the digest sign-up behind the event gate", () => {
  it("takes an email by POST only, and 404s other methods and a trailing slash", async () => {
    const { id, token } = await makeEvent();
    for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
      expect((await signUp(method, `/e/${token}/digest`)).status, method).toBe(404);
    }
    const head = await signUp("HEAD", `/e/${token}/digest`);
    expect(head.status).toBe(404);
    expect(await head.text()).toBe("");
    expect((await signUp("POST", `/e/${token}/digest/`)).status).toBe(404);
    expect(await subscriberCount(id)).toBe(0);
    expect((await signUp("POST", `/e/${token}/digest`)).status).toBe(204);
    expect(await subscriberCount(id)).toBe(1);
  });

  it("404s an unknown, malformed or encoded token, and an encoded path", async () => {
    const { id, token } = await makeEvent();
    const paths = [
      `/e/${"0".repeat(32)}/digest`,
      `/e/${token.toUpperCase()}/digest`,
      `/e/${token.slice(1)}/digest`,
      `/e/${token}0/digest`,
      "/e/not-a-token/digest",
      `/e/${encode(token)}/digest`,
      `/e/${token}/%64igest`,
    ];
    for (const path of paths) {
      expect((await signUp("POST", path)).status, path).toBe(404);
    }
    expect(await subscriberCount(id)).toBe(0);
  });

  it("asks for the password before looking at the method or path, and takes the email once the host is in", async () => {
    const { id, token } = await makeEvent();
    await protect(id);
    const refused = await signUp("POST", `/e/${token}/digest`);
    expect(refused.status).toBe(401);
    expect(await refused.text()).toBe("Password required.");
    for (const method of ["GET", "PUT", "HEAD"]) {
      expect((await signUp(method, `/e/${token}/digest`)).status, method).toBe(401);
    }
    expect((await signUp("POST", `/e/${token}/%64igest`)).status).toBe(401);
    expect((await signUp("POST", `/e/${token}/digest/`)).status).toBe(401);
    expect((await signUp("POST", `/e/${encode(token)}/digest`)).status).toBe(404);
    expect(await subscriberCount(id)).toBe(0);
    expect((await signUp("POST", `/e/${token}/digest`, await hostCookie())).status).toBe(204);
    expect(await subscriberCount(id)).toBe(1);
  });

  it("404s an invite-only event without an invite, and takes the email with one", async () => {
    const { id, token } = await makeEvent();
    const invite = await inviteOnly(id);
    expect((await signUp("POST", `/e/${token}/digest`)).status).toBe(404);
    expect((await signUp("GET", `/e/${token}/digest`)).status).toBe(404);
    expect((await signUp("POST", `/e/${encode(token)}/digest`)).status).toBe(404);
    expect(await subscriberCount(id)).toBe(0);
    expect((await signUp("POST", `/e/${token}/digest`, `guest_name=Bob; ${invite}`)).status).toBe(204);
    expect(await subscriberCount(id)).toBe(1);
  });

  it("404s an expired event", async () => {
    const { id, token } = await makeEvent();
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() - 1000, id).run();
    expect((await signUp("POST", `/e/${token}/digest`)).status).toBe(404);
    expect(await subscriberCount(id)).toBe(0);
  });
});
