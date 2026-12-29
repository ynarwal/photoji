import { parseBrandJson, type Brand } from "../../core/brand";
import type { LogoUpload } from "./logo";
import type { LogoChange, SentBrand } from "./form";

const FOLDER = "brand-logos/";
const CONTENT_TYPES = { png: "image/png", jpeg: "image/jpeg" } as const;
const FILE_ENDINGS = { png: "png", jpeg: "jpg" } as const;

type LogoFiles = { logo: string; card: string };

function textIn(row: unknown, column: string): string | null {
  const isRow = typeof row === "object" && row !== null;
  const value: unknown = isRow ? Reflect.get(row, column) : null;
  return typeof value === "string" ? value : null;
}

export async function loadBrand(env: Env, email: string): Promise<Brand | null> {
  const row = await env.DB.prepare("SELECT json_object('name', name, 'colour', colour, 'website', website, 'logo', logo, 'card', card) AS brand FROM photographer_brands WHERE email = ?").bind(email).first();
  return parseBrandJson(textIn(row, "brand"));
}

async function storeLogo(env: Env, { logo, card }: LogoUpload): Promise<LogoFiles> {
  const id = crypto.randomUUID().replaceAll("-", "");
  const files = { logo: `${id}-${logo.width}x${logo.height}.${FILE_ENDINGS[logo.type]}`, card: `${id}-card.jpg` };
  const puts = await Promise.allSettled([
    env.PHOTOS.put(FOLDER + files.logo, logo.bytes, { httpMetadata: { contentType: CONTENT_TYPES[logo.type] } }),
    env.PHOTOS.put(FOLDER + files.card, card.bytes, { httpMetadata: { contentType: CONTENT_TYPES.jpeg } }),
  ]);
  const failed = puts.find((put) => put.status === "rejected");
  if (failed) {
    await deleteFiles(env, files);
    throw failed.reason;
  }
  return files;
}

async function deleteFiles(env: Env, { logo, card }: { logo: string | null; card: string | null }): Promise<void> {
  const keys = [logo, card].filter((file) => file !== null).map((file) => FOLDER + file);
  if (keys.length > 0) await env.PHOTOS.delete(keys);
}

function savedFiles(env: Env, email: string): D1PreparedStatement {
  return env.DB.prepare("SELECT logo, card FROM photographer_brands WHERE email = ?").bind(email);
}

function filesIn(result: D1Result | undefined): { logo: string | null; card: string | null } {
  const row = result?.results[0];
  return { logo: textIn(row, "logo"), card: textIn(row, "card") };
}

async function newFiles(env: Env, change: LogoChange): Promise<LogoFiles | null> {
  return change.kind === "replace" ? storeLogo(env, change.upload) : null;
}

export async function saveBrand(env: Env, email: string, sent: SentBrand): Promise<void> {
  const { name, colour, website } = sent;
  const files = await newFiles(env, sent.logo);
  const keepsLogo = sent.logo.kind === "keep";
  const upsert = env.DB.prepare(
    `INSERT INTO photographer_brands (email, name, colour, website, logo, card) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
      ON CONFLICT (email) DO UPDATE SET name = excluded.name, colour = excluded.colour, website = excluded.website,
        logo = CASE WHEN ?7 THEN logo ELSE excluded.logo END, card = CASE WHEN ?7 THEN card ELSE excluded.card END`,
  ).bind(email, name, colour, website?.href ?? null, files?.logo ?? null, files?.card ?? null, keepsLogo ? 1 : 0);
  const results = await env.DB.batch([savedFiles(env, email), upsert]).catch(async (error: unknown) => {
    if (files) await deleteFiles(env, files);
    throw error;
  });
  if (!keepsLogo) await deleteFiles(env, filesIn(results[0]));
}

export async function removeBrand(env: Env, email: string): Promise<void> {
  const [saved] = await env.DB.batch([savedFiles(env, email), env.DB.prepare("DELETE FROM photographer_brands WHERE email = ?").bind(email)]);
  await deleteFiles(env, filesIn(saved));
}

export async function readBrandFile(env: Env, file: string): Promise<R2ObjectBody | null> {
  const live = await env.DB.prepare("SELECT 1 FROM photographer_brands WHERE logo = ?1 OR card = ?1").bind(file).first();
  return live === null ? null : env.PHOTOS.get(FOLDER + file);
}
