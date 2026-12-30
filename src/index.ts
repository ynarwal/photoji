import { Hono } from "hono";
import { landingPage } from "./pages/landing";
import { organisersPage } from "./pages/organisers";
import { pricingPage } from "./pages/pricing";
import { privacyPage } from "./pages/privacy";
import { termsPage } from "./pages/terms";
import { ICON_SVG } from "./app-icon";
import { DRAWING_ROUTE, drawingAt } from "./drawn/files";
import { sessionEmail, sessionRenewal } from "./core/host-session";
import { clientScriptUrl } from "./core/client-scripts";
import { CLIENT_SCRIPTS } from "./core/client-scripts.generated";
import { HOST_LAYOUT_CSS } from "./core/host-layout";
import { SHARED_CSS } from "./pages/styles";
import { MARKETING_CSS, MARKETING_STYLESHEET_URL, setStylesheet } from "./pages/stylesheet";
import { offlinePage } from "./pages/not-found";
import { offlineWorkerScript } from "./pages/offline-worker";
import {
  ALBERT_FONT_PATH,
  ALUMNI_FONT_PATH,
  BRICOLAGE_FONT_PATH,
  GEIST_FONT_PATH,
  GEIST_MONO_FONT_PATH,
  JETBRAINS_MONO_FONT_PATH,
  WRAPPER_FONT_PATH,
} from "./fonts";
import wrapperFont from "../public/fonts/wrapper-800.woff2";
import geistFont from "../public/fonts/geist-variable.woff2";
import geistMonoFont from "../public/fonts/geist-mono-500.woff2";
import alumniFont from "../public/fonts/alumni-sans-variable.woff2";
import bricolageFont from "../public/fonts/bricolage-grotesque-700.woff2";
import albertFont from "../public/fonts/albert-sans-variable.woff2";
import jetbrainsMonoFont from "../public/fonts/jetbrains-mono-500.woff2";
import icon180 from "../images/icon-180.png";
import icon512 from "../images/icon-512.png";
import previewImage from "../images/preview.png";
import {
  APP_NAME,
  APP_SHORT_NAME,
  HOST_MANIFEST_PATH,
  OFFLINE_PATH,
  WORKER_PATH,
  errorPage,
  html,
  manifestResponse,
  notFound,
  requestCountry,
  withSecurityHeaders,
} from "./core/html";
import { httpsAddressFor } from "./core/https";
import { siteAddressFor } from "./core/redirect-domain";
import { companyFor, companyLook, errorLook, siteGate } from "./core/site";
import { passwordForm, refusedOrNotFound } from "./core/access";
import { startPageReads } from "./features/event-page";
import { isStudioOn } from "./core/studio-sale";
import { currencyFor, hasSubscription } from "./features/plans";
import type { CompanySite } from "./core/queries";
import { FEATURES } from "./features";
import type { AppEnv } from "./core/feature";
import { nightlyFinishedAt, recordNightlyFinished } from "./features/expiry";

export { formatEventDate, formatEventDates } from "./core/html";
export { expirySheet, formatExpiry, runDigests, runExpiry, runHostSummaries, runRecaps } from "./features/expiry";

const PUBLIC_PATHS = ["/", "/demo", "/privacy", "/terms", "/pricing", "/organisers", "/feedback"];
const OCCASION_PATHS = ["/weddings", "/birthdays", "/races", "/conferences", "/trips", "/work-events", "/street-parties"];
const CRAWLABLE_FILES = ["/assets/", "/fonts/", "/icon.svg$", "/icon-180.png$", "/preview.png$"];
const HOST_EVENT_PAGE_PARTS = FEATURES.flatMap((feature) => feature.hostEventPage ?? []);
const EVENT_PAGE_PARTS = FEATURES.flatMap((feature) => feature.eventPage ?? []);
const EARLY_STARTS = [startPageReads(EVENT_PAGE_PARTS), ...FEATURES.flatMap((feature) => feature.earlyStarts ?? [])];
const STYLESHEET_CSS = SHARED_CSS + HOST_LAYOUT_CSS + FEATURES.map((feature) => feature.css ?? "").join("");
const STYLESHEET_URL = setStylesheet(STYLESHEET_CSS);

// workerd rejects a named export of the main module that isn't a function or handler, so the stylesheet is exported as a function.
export function servedStylesheet(): { url: string; css: string } {
  return { url: STYLESHEET_URL, css: STYLESHEET_CSS };
}

const CRAWLABLE = [...[...PUBLIC_PATHS, ...OCCASION_PATHS].map((path) => `${path}$`), ...CRAWLABLE_FILES];
const ROBOTS_TXT = `User-agent: *\n${CRAWLABLE.map((path) => `Allow: ${path}\n`).join("")}Disallow: /\n`;
// Crawlers that robots.txt keeps out never read a page's meta tag, so event and host responses say noindex in a header too.
const PRIVATE_PATH = /^\/(e|i|download)\/|^\/(host|admin|login|logout)(\/|$)/;

function withNoindex(request: Request, response: Response): Response {
  const isPrivate = PRIVATE_PATH.test(new URL(request.url).pathname);
  if (!isPrivate || response.headers.has("x-robots-tag")) return response;
  const marked = new Response(response.body, response);
  marked.headers.set("x-robots-tag", "noindex");
  return marked;
}

const CLIENT_SCRIPT_ROUTE = "/assets/:file{[a-z-]+\\.[0-9a-f]+\\.js}";
const STYLESHEET_ROUTE = "/assets/:file{styles\\.[0-9a-f]+\\.css}";
const MARKETING_STYLESHEET_ROUTE = "/assets/:file{marketing\\.[0-9a-f]+\\.css}";
const IMMUTABLE = "public, max-age=31536000, immutable";
const ICON_CACHE = "public, max-age=86400";

const INSTALL_FILES: Record<string, () => Response> = {
  [HOST_MANIFEST_PATH]: () => manifestResponse({ name: APP_NAME, shortName: APP_SHORT_NAME, startUrl: "/host", scope: "/" }),
  [WRAPPER_FONT_PATH]: () => new Response(wrapperFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  [GEIST_FONT_PATH]: () => new Response(geistFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  [GEIST_MONO_FONT_PATH]: () => new Response(geistMonoFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  [ALUMNI_FONT_PATH]: () => new Response(alumniFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  [BRICOLAGE_FONT_PATH]: () => new Response(bricolageFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  [ALBERT_FONT_PATH]: () => new Response(albertFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  [JETBRAINS_MONO_FONT_PATH]: () => new Response(jetbrainsMonoFont, { headers: { "content-type": "font/woff2", "cache-control": IMMUTABLE } }),
  "/icon.svg": () => new Response(ICON_SVG, { headers: { "content-type": "image/svg+xml", "cache-control": ICON_CACHE } }),
  "/icon-180.png": () => new Response(icon180, { headers: { "content-type": "image/png", "cache-control": ICON_CACHE } }),
  "/icon-512.png": () => new Response(icon512, { headers: { "content-type": "image/png", "cache-control": ICON_CACHE } }),
  "/preview.png": () => new Response(previewImage, { headers: { "content-type": "image/png", "cache-control": ICON_CACHE } }),
};

// A company's address keeps its own offline page, with its app's name and theme in place of ours.
const OFFLINE_FILES: Record<string, (page: string) => Response> = {
  [WORKER_PATH]: (page) => new Response(offlineWorkerScript(page), { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" } }),
  [OFFLINE_PATH]: (page) => new Response(page, { headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } }),
};

const cssFile = (css: string) => new Response(css, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": IMMUTABLE } });
const ASSET_FILES: Record<string, () => Response> = {
  [STYLESHEET_URL]: () => cssFile(STYLESHEET_CSS),
  [MARKETING_STYLESHEET_URL]: () => cssFile(MARKETING_CSS),
};
for (const [name, script] of Object.entries(CLIENT_SCRIPTS)) {
  ASSET_FILES[clientScriptUrl(name)] = () => new Response(script.code, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": IMMUTABLE } });
}

// By the path as sent: Hono also routes HEAD and percent-decoded paths here, which never got a file before.
function staticFile(request: Request, files: Record<string, () => Response>): Response {
  const respond = files[new URL(request.url).pathname];
  if (!respond || request.method !== "GET") return notFound();
  return respond();
}

export const app = new Hono<AppEnv>();

// Share tokens, ids and guest names never reach the log.
export function pathPattern(path: string): string {
  const segments = path.split("/");
  return segments
    .map((segment, i) => {
      const followsEventPrefix = i === 2 && (segments[1] === "e" || segments[1] === "i");
      if (followsEventPrefix) return ":token";
      const isId = /^[0-9a-f-]{8,}(\.zip)?$/i.test(segment) || /^\d+$/.test(segment);
      if (isId) return ":id";
      const isRouteWord = /^[a-z0-9]+([.-][a-z0-9]+)*$/.test(segment);
      return isRouteWord || segment === "" ? segment : ":segment";
    })
    .join("/");
}

app.onError(async (error, c) => {
  const route = `${c.req.method} ${pathPattern(new URL(c.req.url).pathname)}`;
  const message = error instanceof Error ? error.message : "unknown error";
  const stack = error instanceof Error ? (error.stack ?? "no stack") : "no stack";
  console.error(`500 ${route}: ${message}\n${stack}`);
  return new Response(errorPage(await errorLook(c.req.raw, c.env)), { status: 500, headers: { "content-type": "text/html; charset=utf-8" } });
});
app.notFound(() => notFound());

app.use(async (c, next) => {
  const httpsAddress = httpsAddressFor(c.req.raw);
  if (httpsAddress) return c.redirect(httpsAddress, 301);
  return next();
});

app.use(async (c, next) => {
  const siteAddress = siteAddressFor(c.req.raw);
  if (siteAddress) return new Response(null, { status: 301, headers: { location: siteAddress, "cache-control": "no-store" } });
  return next();
});

app.use(sessionRenewal());
app.use(siteGate(EARLY_STARTS));

app.use(async (c, next) => {
  c.set("hostEventPageParts", HOST_EVENT_PAGE_PARTS);
  c.set("eventPageParts", EVENT_PAGE_PARTS);
  await next();
});

for (const path of Object.keys(INSTALL_FILES)) app.get(path, (c) => staticFile(c.req.raw, INSTALL_FILES));
for (const path of Object.keys(OFFLINE_FILES)) {
  app.get(path, async (c) => {
    const respond = OFFLINE_FILES[new URL(c.req.url).pathname];
    if (!respond || c.req.method !== "GET") return notFound();
    const company = await companyFor(c.req.raw, c.env);
    return respond(offlinePage(company ? companyLook(company) : null));
  });
}
app.get(CLIENT_SCRIPT_ROUTE, (c) => staticFile(c.req.raw, ASSET_FILES));
app.get(DRAWING_ROUTE, (c) => {
  const svg = c.req.method === "GET" ? drawingAt(new URL(c.req.url).pathname) : null;
  if (svg === null) return notFound();
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "content-security-policy": "default-src 'none'", "x-content-type-options": "nosniff", "cache-control": IMMUTABLE } });
});
app.get(STYLESHEET_ROUTE, (c) => staticFile(c.req.raw, ASSET_FILES));
app.get(MARKETING_STYLESHEET_ROUTE, (c) => staticFile(c.req.raw, ASSET_FILES));
// Says whether the secrets are set, never what they are, so the deploy can fail when a host could pay and never be upgraded.
app.get("/health", async (c) => {
  const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, RESEND_API_KEY } = c.env;
  return Response.json({
    status: "ok",
    version: DEPLOYED_VERSION,
    nightly_finished_at: await nightlyFinishedAt(c.env),
    payments_configured: Boolean(STRIPE_SECRET_KEY && STRIPE_WEBHOOK_SECRET),
    email_configured: Boolean(RESEND_API_KEY),
  });
});
app.get("/robots.txt", () => new Response(ROBOTS_TXT, { headers: { "content-type": "text/plain; charset=utf-8" } }));
app.get("/sitemap.xml", (c) => {
  const origin = new URL(c.req.url).origin;
  const urls = PUBLIC_PATHS.map((path) => `<url><loc>${origin}${path}</loc></url>`).join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
});
async function isSignedIn(request: Request, env: Env): Promise<boolean> {
  return (await sessionEmail(request, env)) !== null;
}
async function readerOf(request: Request, env: Env): Promise<{ company: CompanySite | null; isHost: boolean; hasStudioPlan: boolean }> {
  const [company, email] = await Promise.all([companyFor(request, env), sessionEmail(request, env)]);
  const hasStudioPlan = isStudioOn(env) || (email !== null && (await hasSubscription(env, email)));
  return { company, isHost: email !== null, hasStudioPlan };
}
app.get("/privacy", async (c) => {
  const { company, isHost, hasStudioPlan } = await readerOf(c.req.raw, c.env);
  return privacyPage(company, isHost, hasStudioPlan);
});
app.get("/terms", async (c) => {
  const { company, isHost, hasStudioPlan } = await readerOf(c.req.raw, c.env);
  return termsPage(company, isHost, hasStudioPlan, !isStudioOn(c.env));
});
app.all("/", async (c) => {
  const isHost = await isSignedIn(c.req.raw, c.env);
  return html(landingPage(isHost, new URL(c.req.url).origin, currencyFor(requestCountry(c.req.raw)), isStudioOn(c.env)));
});
for (const path of OCCASION_PATHS) app.get(path, (c) => c.redirect("/", 301));
app.get("/pricing", async (c) => {
  const isHost = await isSignedIn(c.req.raw, c.env);
  return html(pricingPage(isHost, new URL(c.req.url).origin, currencyFor(requestCountry(c.req.raw)), isStudioOn(c.env)));
});
app.get("/organisers", async (c) => organisersPage({ currency: currencyFor(requestCountry(c.req.raw)), isHost: await isSignedIn(c.req.raw, c.env), isStudioSold: isStudioOn(c.env) }));
for (const feature of FEATURES) {
  if (feature.routes) app.route(feature.basePath, feature.routes);
}
// Last, so every feature's routes answer first.
app.all("/e/:token/password", passwordForm);
app.all("/e/*", refusedOrNotFound);

const FIVE_MINUTE_CRON = "*/5 * * * *";
type JobName = "scheduled" | "everyFiveMinutes";

// Each feature's job runs even when an earlier one threw; the run still ends in an error naming the failures.
async function runFeatureJobs(env: Env, job: JobName, label: string): Promise<void> {
  const failed: string[] = [];
  for (const feature of FEATURES) {
    const run = feature[job];
    if (!run) continue;
    try {
      await run(env);
    } catch (error) {
      console.error(`${label} ${feature.name} failed: ${error instanceof Error ? error.message : "unknown error"}`);
      failed.push(feature.name);
    }
  }
  if (failed.length > 0) throw new Error(`${label} jobs failed: ${failed.join(", ")}`);
}

export default {
  async scheduled(controller, env) {
    if (controller.cron === FIVE_MINUTE_CRON) return runFeatureJobs(env, "everyFiveMinutes", "five-minute");
    await runFeatureJobs(env, "scheduled", "nightly");
    await recordNightlyFinished(env, Date.now());
  },
  async fetch(request, env, ctx) {
    return withNoindex(request, await withSecurityHeaders(await app.fetch(request, env, ctx)));
  },
} satisfies ExportedHandler<Env>;
