import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { hashToken } from "../src/core/host-session";

export const ORIGIN = "https://example.com";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export function pngBytes(width: number, height: number, size = 200): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

export function jpegBytes(width: number, height: number, size = 200): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  bytes.set([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 11, 8]);
  const view = new DataView(bytes.buffer);
  view.setUint16(13, height);
  view.setUint16(15, width);
  return bytes;
}

export function webpBytes(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(64);
  bytes.set(new TextEncoder().encode("RIFF    WEBPVP8X"));
  bytes.set([width - 1, (width - 1) >> 8, 0], 24);
  bytes.set([height - 1, (height - 1) >> 8, 0], 27);
  return bytes;
}

export async function signIn(email: string): Promise<string> {
  const session = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(session), email, Date.now() + HOUR).run();
  return `session=${session}`;
}

export type MadeEvent = { id: number; token: string };

export async function makeEvent(host: string, changes: Record<string, string | number | null> = {}): Promise<MadeEvent> {
  const token = crypto.randomUUID().replaceAll("-", "");
  const row = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, plan) VALUES (?, 'Ana & Theo', '2026-06-01', ?, ?, ?, 'free') RETURNING id")
    .bind(host, token, Date.now(), Date.now() + 90 * DAY)
    .first<{ id: number }>();
  if (!row) throw new Error("The event was not saved");
  for (const [column, value] of Object.entries(changes)) await env.DB.prepare(`UPDATE events SET ${column} = ? WHERE id = ?`).bind(value, row.id).run();
  return { id: row.id, token };
}

export type SavedBrand = { name: string; colour?: string | null; website?: string | null; logo?: string | null; card?: string | null };

export async function saveRow(email: string, { name, colour = null, website = null, logo = null, card = null }: SavedBrand): Promise<void> {
  await env.DB.prepare("INSERT OR REPLACE INTO photographer_brands (email, name, colour, website, logo, card) VALUES (?, ?, ?, ?, ?, ?)").bind(email, name, colour, website, logo, card).run();
}

export async function open(path: string, cookie = "", origin = ORIGIN): Promise<{ status: number; text: string; headers: Headers }> {
  const response = await exports.default.fetch(`${origin}${path}`, { headers: { cookie }, redirect: "manual" });
  return { status: response.status, text: await response.text(), headers: response.headers };
}

export type BrandForm = Record<string, string | Uint8Array<ArrayBuffer>>;

export function formOf(fields: BrandForm): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, typeof value === "string" ? value : new File([value], "logo.png", { type: "image/png" }));
  return form;
}

export async function send(path: string, cookie: string, fields: BrandForm = {}): Promise<{ status: number; text: string; location: string | null }> {
  const packed = new Request(`${ORIGIN}${path}`, { method: "POST", body: formOf(fields) });
  const body = await packed.arrayBuffer();
  const headers = { cookie, "content-type": packed.headers.get("content-type") ?? "", "content-length": String(body.byteLength) };
  const response = await exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", headers, body, redirect: "manual" });
  return { status: response.status, text: await response.text(), location: response.headers.get("location") };
}
