import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { sessionEmail, sessionHash } from "../../core/host-session";
import { BRAND_PATH, brandPagePath } from "../../core/host-pages";
import { badRequest, notFound } from "../../core/html";
import { findHostEvents } from "../../core/queries";
import { parseBrandForm } from "./form";
import { UPLOAD_MAX_BYTES } from "./logo";
import { loadBrand, readBrandFile, removeBrand, saveBrand } from "./queries";
import { brandPage, type BrandNotice, type BrandPageProps } from "./views";

export const routes = new Hono<AppEnv>();

routes.get(BRAND_PATH, (c) => showBrand(c.req.raw, c.env));
routes.post(BRAND_PATH, (c) => receiveBrand(c.req.raw, c.env));
routes.post(`${BRAND_PATH}/remove`, (c) => forgetBrand(c.req.raw, c.env));
routes.get("/brand-logos/:file{[a-z0-9_.-]+}", (c) => brandFile(c.env, c.req.param("file")));

const NOTICES: readonly BrandNotice[] = ["saved", "removed"];

function toSignIn(request: Request): Response {
  return Response.redirect(new URL("/login", request.url).href, 302);
}

function eventIdIn(request: Request): number | null {
  const id = new URL(request.url).searchParams.get("event") ?? "";
  return /^[1-9]\d{0,14}$/.test(id) ? Number(id) : null;
}

function backToBrand(request: Request, notice: BrandNotice): Response {
  const location = new URL(brandPagePath(eventIdIn(request)), request.url);
  location.searchParams.set("done", notice);
  return new Response(null, { status: 303, headers: { location: location.pathname + location.search } });
}

async function lastTypedName(request: Request, env: Env): Promise<string | null> {
  const tokenHash = await sessionHash(request);
  if (tokenHash === null) return null;
  const events = await findHostEvents(env, tokenHash);
  return events.find((event) => event.site_id === null && event.booking_name !== null)?.booking_name ?? null;
}

async function showPage(request: Request, env: Env, email: string, shown: Pick<BrandPageProps, "notice" | "refused">, status = 200): Promise<Response> {
  const brand = await loadBrand(env, email);
  const typedName = brand ? null : await lastTypedName(request, env);
  return brandPage({ brand, typedName, eventId: eventIdIn(request), ...shown }, status);
}

function sentForm(body: Request): Promise<FormData | null> {
  return body.formData().catch(() => null);
}

async function showBrand(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (email === null) return toSignIn(request);
  const done = new URL(request.url).searchParams.get("done");
  const notice = NOTICES.find((name) => name === done) ?? null;
  return showPage(request, env, email, { notice, refused: null });
}

async function receiveBrand(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (email === null) return toSignIn(request);
  const length = Number(request.headers.get("content-length") ?? Number.NaN);
  if (!(length <= UPLOAD_MAX_BYTES)) return badRequest("That logo is too big to send. Choose it again on the page.");
  const form = await sentForm(request);
  if (!form) return badRequest("Invalid form.");
  const parsed = await parseBrandForm(form);
  if (parsed.kind === "refused") return showPage(request, env, email, { notice: null, refused: parsed }, 400);
  await saveBrand(env, email, parsed.sent);
  return backToBrand(request, "saved");
}

async function forgetBrand(request: Request, env: Env): Promise<Response> {
  const email = await sessionEmail(request, env);
  if (email === null) return toSignIn(request);
  await removeBrand(env, email);
  return backToBrand(request, "removed");
}

async function brandFile(env: Env, file: string): Promise<Response> {
  const object = await readBrandFile(env, file);
  if (!object) return notFound();
  return new Response(object.body, {
    headers: {
      "content-type": file.endsWith(".png") ? "image/png" : "image/jpeg",
      etag: object.httpEtag,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, noimageindex",
      "content-security-policy": "default-src 'none'",
    },
  });
}
