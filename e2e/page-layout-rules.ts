// Which pages the layout check opens, and which of their faults are known. A unit test reads this list too, and fails when a page's route is missing from it.

export type EventKind = "new" | "albums" | "busy" | "full" | "long words" | "hidden" | "password" | "invite-only" | "just me";
export type Visitor = "stranger" | "guest" | "host" | "admin";
// For an admin, `id` is a company's.
export type Place = { token: string; id: number };

export type Screen = {
  name: string;
  route: string;
  path: (event: Place) => string;
  as: Visitor;
  // An element only the right page shows, so an error page can't pass as it.
  shows: string;
  event?: EventKind;
  status?: number;
  // Where the browser ends up, when that isn't the address it opened.
  landsOn?: (event: Place) => string;
};

const EVENT = "GET /e/:token{[0-9a-f]{32}}";
const HOST_EVENT = "GET /host/events/:id{[0-9]+}";
const HOST_PAGE = `${HOST_EVENT}/:page{guest-page|settings|stats}`;
const ADMIN_COMPANY = "GET /admin/sites/:id{[0-9]+}";
const NOBODYS_TOKEN = "0".repeat(32);

const guestPage = (event: EventKind, as: Visitor, shows = "#toolbar"): Screen => ({ name: `the guest page of a ${event} event for a ${as}`, route: EVENT, path: ({ token }) => `/e/${token}`, as, event, shows });
const slideshow = (event: EventKind, shows = "#stage img.on"): Screen => ({ name: `the slideshow of a ${event} event`, route: `${EVENT}/slideshow`, path: ({ token }) => `/e/${token}/slideshow`, as: "stranger", event, shows });

export const GUEST_SCREENS: Screen[] = [
  guestPage("new", "stranger", "#empty"),
  guestPage("new", "host", "#empty"),
  guestPage("albums", "guest", "#empty"),
  guestPage("albums", "host", "#empty"),
  guestPage("busy", "stranger", "#grid button.open"),
  guestPage("busy", "guest", "#grid button.open"),
  guestPage("busy", "host", "#grid button.open"),
  guestPage("full", "guest", "#grid button.open"),
  guestPage("long words", "guest", "#grid button.open"),
  guestPage("hidden", "guest"),
  guestPage("just me", "guest", "#found-begin"),
  { ...guestPage("password", "stranger", "input[name=password]"), status: 401 },
  guestPage("invite-only", "stranger", "input[name=email]"),
  slideshow("busy"),
  slideshow("albums", "#empty"),
  slideshow("long words"),
  slideshow("hidden", "#waiting"),
];

const hostPages = (event: EventKind): Screen[] => [
  { name: `Share for a ${event} event`, route: HOST_EVENT, path: ({ id }) => `/host/events/${id}`, as: "host", event, shows: "#section-nav" },
  ...["guest-page", "settings", "stats"].map((page): Screen => ({ name: `the host's ${page} for a ${event} event`, route: HOST_PAGE, path: ({ id }) => `/host/events/${id}/${page}`, as: "host", event, shows: "#section-nav" })),
];
const cards = (event: EventKind): Screen => ({ name: `the print kit of a ${event} event`, route: `${HOST_EVENT}/cards`, path: ({ id }) => `/host/events/${id}/cards`, as: "host", event, shows: "#kit-line-input" });
export const LIKER_ID = "11111111-0000-4000-8000-000000000001";
const favouritesOf = (event: EventKind): Screen => ({ name: `one person's favourites in a ${event} event`, route: `${HOST_EVENT}/favourites/:person{[0-9a-f-]{13}}`, path: ({ id }) => `/host/events/${id}/favourites/${LIKER_ID.slice(0, 13)}`, as: "host", event, shows: ".liked img" });

export const HOST_SCREENS: Screen[] = [
  ...hostPages("new"),
  ...hostPages("busy"),
  ...hostPages("long words"),
  cards("busy"),
  cards("long words"),
  favouritesOf("long words"),
  { name: "Upgrade", route: `${HOST_EVENT}/upgrade`, path: ({ id }) => `/host/events/${id}/upgrade`, landsOn: ({ id }) => `/host/events/${id}`, as: "host", event: "new", shows: "#upgrade-sheet[open]" },
  { name: "the host's events", route: "GET /host", path: () => "/host", as: "host", event: "long words", shows: "main h2" },
  { name: "the host's first visit", route: "GET /host", path: () => "/host", as: "host", shows: "#empty-title" },
  { name: "the new event form", route: "GET /host/new", path: () => "/host/new", as: "host", shows: "form.card input[name=name]" },
  { name: "the host's packs", route: "GET /host/packs", path: () => "/host/packs", as: "host", shows: "#pack-title" },
  { name: "the photographer's brand", route: "GET /host/brand", path: () => "/host/brand", as: "host", shows: "#brand-form" },
  { name: "the admin's companies", route: "GET /admin", path: () => "/admin", as: "admin", shows: "form.card input[name=hostname]" },
  { name: "the admin's page of a company", route: ADMIN_COMPANY, path: ({ id }) => `/admin/sites/${id}`, as: "admin", shows: "#look .mock" },
];

const page = (path: string, shows: string, route = `GET ${path}`): Screen => ({ name: path, route, path: () => path, as: "stranger", shows });

export const PUBLIC_SCREENS: Screen[] = [
  page("/", ".landing h1", "ALL /"),
  page("/pricing", "#pricing-title"),
  page("/organisers", ".org-top h1"),
  page("/feedback", "#listeners"),
  page("/privacy", ".info h1"),
  page("/terms", ".info h1"),
  page("/demo", "#grid button.open"),
  page("/login", "input[name=email]"),
  page("/login?next=/host/new", "input[name=email]", "GET /login"),
  { ...page(`/login/verify?token=${NOBODYS_TOKEN}`, "p a[href='/login']", "GET /login/verify"), status: 400 },
  page(`/unsubscribe/${NOBODYS_TOKEN}`, "body.auth h1", "GET /unsubscribe/:token{[0-9a-f]{32}}"),
  { ...page(`/i/${NOBODYS_TOKEN}`, "h1", "GET /i/:token{[0-9a-f]{32}}"), status: 404 },
  page("/offline", "h1"),
  { ...page("/e/nothing-here", "h1.label", "ALL /e/*"), status: 404 },
];

export type RoutesWithoutPage = { reason: string; routes: string[] };

// Routes a browser can open that show no page of their own. Give the reason, or add the page to a list above.
export const ROUTES_WITHOUT_PAGE: RoutesWithoutPage[] = [
  {
    reason: "Fonts, icons, pictures, scripts and stylesheets.",
    routes: [
      ...["wrapper-800", "geist-variable", "geist-mono-500", "alumni-sans-variable", "albert-sans-variable", "bricolage-grotesque-700", "jetbrains-mono-500"].map((font) => `GET /fonts/${font}.woff2`),
      "GET /icon.svg",
      "GET /icon-180.png",
      "GET /icon-512.png",
      "GET /preview.png",
      "GET /sw.js",
      "GET /assets/:file{[a-z-]+\\.[0-9a-f]+\\.js}",
      "GET /assets/:file{styles\\.[0-9a-f]+\\.css}",
      "GET /assets/:file{marketing\\.[0-9a-f]+\\.css}",
      "GET /assets/:file{(?:crowd|sheet|selfie)\\.[0-9a-f]+\\.svg}",
      "GET /theme/:file{[a-z0-9_.-]+}",
      "GET /brand-logos/:file{[a-z0-9_.-]+}",
      `${EVENT}/theme/:file{[a-z0-9_.-]+}`,
      ...["icons", "previews", "headers", "fonts"].map((kind) => `GET /site-${kind}/:site{[0-9]+}/:file{[a-z0-9_.-]+}`),
      `${HOST_EVENT}/qr.svg`,
      `${ADMIN_COMPANY}/files/:file{[a-z0-9_.-]+}`,
    ],
  },
  { reason: "Sent to the home page, which took their place.", routes: ["/weddings", "/birthdays", "/races", "/conferences", "/trips", "/work-events", "/street-parties"].map((path) => `GET ${path}`) },
  { reason: "Read by phones, crawlers and monitors.", routes: ["GET /manifest.webmanifest", `${EVENT}/manifest.webmanifest`, "GET /robots.txt", "GET /sitemap.xml", "GET /health"] },
  {
    reason: "Photos and zips.",
    routes: [`${EVENT}/photos/:id{[0-9a-f-]{36}}/:kind{thumb|display|original}`, `${EVENT}/photos.zip`, "GET /download/:file{[0-9a-f]{32}\\.zip}"],
  },
  {
    reason: "Fetched by a script on a page that is checked.",
    routes: [`${EVENT}/albums`, `${EVENT}/faces`, `${EVENT}/face-records`, `${EVENT}/slideshow/photos`, `${EVENT}/photos/room`, `${EVENT}/photos/:id{[0-9a-f-]{36}}/comments`, `${EVENT}/photos/:id{[0-9a-f-]{36}}/like`, `${HOST_EVENT}/cover-photos`, `${HOST_EVENT}/face-records`, `${HOST_EVENT}/edit`, `${HOST_EVENT}/favourites`],
  },
  { reason: "The sample event's photos and answers. Its page is /demo.", routes: ["ALL /e/demo/*"] },
  { reason: "Not on sale yet, so it answers 404 until FEATURE_FLAG_STUDIO is on.", routes: ["GET /host/studio", "GET /host/studio/manage"] },
  { reason: "Where the password form posts to. The form itself is on the event's link.", routes: ["ALL /e/:token/password"] },
];

export type KnownProblem = { screens: string[]; starts: string; reason: string };

// Faults that are on main today. Whoever fixes one deletes its line, so the check notices if it comes back.
export const KNOWN_PROBLEMS: KnownProblem[] = [];

export function newProblems(screen: string, found: string[], known = KNOWN_PROBLEMS): string[] {
  const excused = known.filter(({ screens }) => screens.includes(screen));
  return found.filter((problem) => !excused.some(({ starts }) => problem.startsWith(starts)));
}
