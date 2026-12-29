import { singleLine } from "./single-line";
import { COLOUR_PATTERN, fieldsOf, isReadable, readableColourNear, rgbOf, type Palette, type SiteTheme, type Theme } from "./theme";

export const OUR_COLOURS: Theme["colours"] = {
  light: { background: "#f8f8f8", text: "#1b1b1b", mutedText: "#585858", brand: "#1b1b1b", onBrand: "#f8f8f8" },
  dark: { background: "#0f0f0f", text: "#e8e8e8", mutedText: "#b4b4b4", brand: "#e8e8e8", onBrand: "#0f0f0f" },
};

export const BUSINESS_NAME_MAX = 60;
export const PLAIN_COLOUR = OUR_COLOURS.light.brand;
const WEBSITE_MAX = 300;
const GREY_SPREAD_MAX = 24;
const WITH_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const PUBLIC_HOSTNAME = /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
const LOGO_FILE = /^[0-9a-f]{32}-([1-9]\d{0,3})x([1-9]\d{0,3})\.(?:png|jpg)$/;
const CARD_FILE = /^[0-9a-f]{32}-card\.jpg$/;

export type Website = { readonly href: string; readonly host: string };
export type BrandLogo = { readonly file: string; readonly card: string; readonly width: number; readonly height: number };
export type Brand = { readonly name: string; readonly colour: string | null; readonly website: Website | null; readonly logo: BrandLogo | null };
export type BrandLook = { readonly siteId: null; readonly theme: Theme; readonly brand: Brand };
export type EventLook = SiteTheme | BrandLook;
export type ModePair = { readonly light: string; readonly dark: string };

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseBusinessName(value: unknown): Parsed<string> {
  const name = singleLine(value);
  if (name === "") return { ok: false, error: "Type your business name first." };
  if (name.length > BUSINESS_NAME_MAX) return { ok: false, error: `Your business name must be ${BUSINESS_NAME_MAX} characters or fewer.` };
  return { ok: true, value: name };
}

export function parseColour(value: unknown): Parsed<string | null> {
  const colour = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (colour === "" || colour === PLAIN_COLOUR) return { ok: true, value: null };
  if (!COLOUR_PATTERN.test(colour)) return { ok: false, error: "Pick a colour like #1f4fd8." };
  return { ok: true, value: colour };
}

export function parseWebsite(value: unknown): Parsed<Website | null> {
  const typed = singleLine(value);
  if (typed === "") return { ok: true, value: null };
  const address = WITH_SCHEME.test(typed) ? typed : `https://${typed}`;
  const url = address.length <= WEBSITE_MAX && URL.canParse(address) ? new URL(address) : null;
  const isPlainHttps = url !== null && url.protocol === "https:" && url.username === "" && url.password === "" && url.port === "";
  if (!isPlainHttps || !PUBLIC_HOSTNAME.test(url.hostname)) return { ok: false, error: "Type your website’s address, like lenapark.com. If it starts with http, change that to https." };
  return { ok: true, value: { href: url.href, host: url.hostname.replace(/^www\./, "") } };
}

export function parseLogoFiles(file: unknown, card: unknown): BrandLogo | null {
  if (typeof file !== "string" || typeof card !== "string") return null;
  const [, width, height] = LOGO_FILE.exec(file) ?? [];
  if (width === undefined || height === undefined || !CARD_FILE.test(card)) return null;
  return { file, card, width: Number(width), height: Number(height) };
}

export function brandFileUrl(file: string): string {
  return `/brand-logos/${file}`;
}

function savedFields(json: string): Map<string, unknown> | null {
  try {
    return fieldsOf(JSON.parse(json));
  } catch {
    return null;
  }
}

export function parseBrandJson(json: string | null): Brand | null {
  if (json === null) return null;
  const fields = savedFields(json);
  const name = parseBusinessName(fields?.get("name"));
  const colour = parseColour(fields?.get("colour") ?? "");
  const website = parseWebsite(fields?.get("website") ?? "");
  if (!name.ok || !colour.ok || !website.ok) {
    console.error("A saved brand does not parse, so its events show the app's own look");
    return null;
  }
  return { name: name.value, colour: colour.value, website: website.value, logo: parseLogoFiles(fields?.get("logo"), fields?.get("card")) };
}

function isGrey(colour: string): boolean {
  const { r, g, b } = rgbOf(colour);
  return Math.max(r, g, b) - Math.min(r, g, b) <= GREY_SPREAD_MAX;
}

function accentOn(colour: string, { background, text }: Palette): string {
  if (isReadable(colour, background)) return colour;
  return isGrey(colour) ? text : readableColourNear(colour, background);
}

function withAccent(palette: Palette, colour: string): Palette {
  return { ...palette, brand: accentOn(colour, palette), onBrand: palette.background };
}

export function brandColours(colour: string | null): Theme["colours"] {
  if (colour === null) return OUR_COLOURS;
  return { light: withAccent(OUR_COLOURS.light, colour), dark: withAccent(OUR_COLOURS.dark, colour) };
}

export function colourNote(colour: string | null): string {
  if (colour === null) return "";
  const { light, dark } = brandColours(colour);
  if (light.brand === colour) return "On dark screens guests see a lighter shade of it, so it stays easy to read.";
  if (dark.brand === colour) return "On light screens guests see a darker shade of it, so it stays easy to read.";
  return "Guests see a darker shade on light screens and a lighter one on dark screens, so it stays easy to read.";
}

function brandLook(brand: Brand): BrandLook {
  const files = { logo: null, icon: null, preview: null, headingFont: null, bodyFont: null, headerImage: null };
  return { siteId: null, brand, theme: { appName: brand.name, colours: brandColours(brand.colour), corners: "soft", header: "rule", ...files, privacyUrl: null } };
}

export function eventLook({ site_theme, brand }: { site_theme: SiteTheme | null; brand: Brand | null }): EventLook | null {
  return site_theme ?? (brand === null ? null : brandLook(brand));
}

export function lineColours(look: EventLook): ModePair | null {
  if (look.siteId === null && look.brand.colour === null) return null;
  const { light, dark } = look.theme.colours;
  return { light: light.brand, dark: dark.brand };
}
