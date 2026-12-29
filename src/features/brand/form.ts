import { parseBusinessName, parseColour, parseWebsite, type Brand, type Parsed, type Website } from "../../core/brand";
import { parseLogoUpload, type LogoUpload } from "./logo";

export type BrandField = "name" | "logo" | "colour" | "website";
export type BrandValues = { name: string; colour: string; website: string };
export type BrandRefusal = { field: BrandField; error: string };
export type LogoChange = { kind: "keep" } | { kind: "remove" } | { kind: "replace"; upload: LogoUpload };
export type SentBrand = { name: string; colour: string | null; website: Website | null; logo: LogoChange };
export type ParsedBrandForm = { kind: "ok"; sent: SentBrand } | { kind: "refused"; values: BrandValues; refusal: BrandRefusal };

function typed(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.slice(0, 500) : "";
}

async function sentBytes(form: FormData, name: string): Promise<Uint8Array | null> {
  const value = form.get(name);
  return value instanceof File && value.size > 0 ? new Uint8Array(await value.arrayBuffer()) : null;
}

async function parseLogoChange(form: FormData): Promise<Parsed<LogoChange>> {
  if (form.get("logo-remove") !== null) return { ok: true, value: { kind: "remove" } };
  const logo = await sentBytes(form, "logo");
  const card = await sentBytes(form, "card");
  if (logo === null && card === null) return { ok: true, value: { kind: "keep" } };
  const upload = parseLogoUpload(logo ?? new Uint8Array(), card ?? new Uint8Array());
  return upload.ok ? { ok: true, value: { kind: "replace", upload: upload.value } } : upload;
}

export async function parseBrandForm(form: FormData): Promise<ParsedBrandForm> {
  const values = { name: typed(form, "name"), colour: typed(form, "colour"), website: typed(form, "website") };
  const refused = (field: BrandField, error: string): ParsedBrandForm => ({ kind: "refused", values, refusal: { field, error } });
  const name = parseBusinessName(values.name);
  if (!name.ok) return refused("name", name.error);
  const logo = await parseLogoChange(form);
  if (!logo.ok) return refused("logo", logo.error);
  const colour = parseColour(values.colour);
  if (!colour.ok) return refused("colour", colour.error);
  const website = parseWebsite(values.website);
  if (!website.ok) return refused("website", website.error);
  return { kind: "ok", sent: { name: name.value, colour: colour.value, website: website.value, logo: logo.value } };
}

export function valuesOf(brand: Brand | null, typedName: string | null): BrandValues {
  if (brand === null) return { name: typedName ?? "", colour: "", website: "" };
  const website = brand.website?.href.replace(/^https:\/\//, "").replace(/\/$/, "") ?? "";
  return { name: brand.name, colour: brand.colour ?? "", website };
}
