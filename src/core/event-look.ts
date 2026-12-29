import { parseBrandJson, type Brand } from "./brand";
import { parseThemeJson, type SiteTheme } from "./theme";

// What an event wears for its guests: its company's theme, or its photographer's brand. Never both.
export type Look = { site_theme: SiteTheme | null; brand: Brand | null };
export type LookJson = { site_theme: string | null; brand: string | null };

// The setup script refuses a theme that doesn't parse, so one that fails here was saved before a stricter parser.
export function siteTheme(siteId: number | null, json: string | null): SiteTheme | null {
  if (siteId === null || json === null) return null;
  const parsed = parseThemeJson(json);
  if (parsed.ok) return { siteId, theme: parsed.theme };
  console.error(`Site ${siteId}'s live theme does not parse, so its events show the app's own look: ${parsed.errors.join(" ")}`);
  return null;
}

export function withSiteTheme<T extends { site_id: number | null; site_theme: string | null }>(row: T): Omit<T, "site_theme"> & { site_theme: SiteTheme | null } {
  return { ...row, site_theme: siteTheme(row.site_id, row.site_theme) };
}

export function withLook<T extends LookJson & { site_id: number | null }>(row: T): Omit<T, keyof Look> & Look {
  return { ...row, site_theme: siteTheme(row.site_id, row.site_theme), brand: parseBrandJson(row.brand) };
}
