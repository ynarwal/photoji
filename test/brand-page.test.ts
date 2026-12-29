import { env } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseBrandForm } from "../src/features/brand/form";
import { CARD_MAX_BYTES, LOGO_MAX_BYTES } from "../src/features/brand/logo";
import { saveBrand } from "../src/features/brand/queries";
import { formOf, jpegBytes, makeEvent, open, pngBytes, saveRow, send, signIn, webpBytes } from "./brand-helpers";

const VERA = "vera@example.com";
const OTHER = "other-brand@example.com";
const GOOD = { name: "Vera Lind Photography", colour: "#0b6e4f", website: "veralind.com" };
const FILES = { logo: pngBytes(300, 80), card: jpegBytes(1200, 630) };

let vera = "";
let other = "";

beforeAll(async () => {
  vera = await signIn(VERA);
  other = await signIn(OTHER);
});

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM photographer_brands").run();
  const { objects } = await env.PHOTOS.list({ prefix: "brand-logos/" });
  if (objects.length > 0) await env.PHOTOS.delete(objects.map((object) => object.key));
});

type Row = { email: string; name: string; colour: string | null; website: string | null; logo: string | null; card: string | null };
const rowOf = (email: string) => env.DB.prepare("SELECT * FROM photographer_brands WHERE email = ?").bind(email).first<Row>();
const storedFiles = async () => (await env.PHOTOS.list({ prefix: "brand-logos/" })).objects.map((object) => object.key.replace("brand-logos/", "")).sort();

describe("saving a brand", () => {
  it("keeps the name, colour and website, and says so on the page", async () => {
    const saved = await send("/host/brand", vera, GOOD);
    expect(saved).toMatchObject({ status: 303, location: "/host/brand?done=saved" });
    expect(await rowOf(VERA)).toEqual({ email: VERA, name: GOOD.name, colour: "#0b6e4f", website: "https://veralind.com/", logo: null, card: null });
    const { text } = await open("/host/brand?done=saved", vera);
    expect(text).toContain("Saved. All your events show it now.");
    expect(text).toContain('value="Vera Lind Photography"');
    expect(text).toContain('value="#0b6e4f"');
    expect(text).toContain('value="veralind.com"');
  });

  it("starts with the name typed for the Book button, so nobody types it twice", async () => {
    await makeEvent(VERA, { booking_name: "Vera L. Studio" });
    expect((await open("/host/brand", vera)).text).toContain('value="Vera L. Studio"');
    expect((await open("/host/brand", other)).text).not.toContain("Vera L. Studio");
  });

  it("goes back to the event it was opened from", async () => {
    expect((await open("/host/brand?event=12", vera)).text).toContain('href="/host/events/12/guest-page"');
    expect((await send("/host/brand?event=12", vera, GOOD)).location).toBe("/host/brand?event=12&done=saved");
    expect((await open("/host/brand?event=//evil.test", vera)).text).not.toContain("evil.test");
  });

  it("shows what was typed and what to fix when a field is refused", async () => {
    const refused = await send("/host/brand", vera, { ...GOOD, website: 'http://x.test/"><script>' });
    expect(refused.status).toBe(400);
    expect(refused.text).toContain("Type your website’s address");
    expect(refused.text).toContain('value="Vera Lind Photography"');
    expect(refused.text).not.toContain('"><script>');
    expect((await send("/host/brand", vera, { ...GOOD, name: "" })).text).toContain("Type your business name first.");
    expect((await send("/host/brand", vera, { ...GOOD, colour: "red" })).text).toContain("Pick a colour like");
    expect(await rowOf(VERA)).toBeNull();
  });

  it("needs a signed-in photographer", async () => {
    for (const path of ["/host/brand", "/host/brand/remove"]) {
      const sent = await send(path, "", GOOD);
      expect(sent.status, path).toBe(302);
      expect(sent.location, path).toMatch(/\/login$/);
    }
    expect((await open("/host/brand")).status).toBe(302);
    expect(await rowOf(VERA)).toBeNull();
  });
});

describe("another host", () => {
  it("can't see, change or remove a photographer's brand, whatever the form says", async () => {
    await send("/host/brand", vera, { ...GOOD, ...FILES });
    const before = await rowOf(VERA);
    const forged = { email: VERA, host_email: VERA, id: VERA, logo_file: before?.logo ?? "", "logo-remove": "on" };
    expect((await send("/host/brand", other, { name: "Not Vera", ...forged })).status).toBe(303);
    expect((await send("/host/brand/remove", other, forged)).status).toBe(303);
    expect(await rowOf(VERA)).toEqual(before);
    expect(await rowOf(OTHER)).toBeNull();
    expect(await storedFiles()).toEqual([before?.logo, before?.card].sort());
    const { text } = await open("/host/brand", other);
    for (const secret of [GOOD.name, "veralind.com", before?.logo ?? "-"]) expect(text).not.toContain(secret);
  });
});

describe("a logo", () => {
  it("is stored under a new unguessable name and served with fixed headers, without a cookie", async () => {
    await send("/host/brand", vera, { ...GOOD, ...FILES });
    const row = await rowOf(VERA);
    expect(row?.logo).toMatch(/^[0-9a-f]{32}-300x80\.png$/);
    expect(row?.card).toMatch(/^[0-9a-f]{32}-card\.jpg$/);
    const logo = await open(`/brand-logos/${row?.logo}`);
    expect(logo.status).toBe(200);
    expect(logo.headers.get("content-type")).toBe("image/png");
    expect(logo.headers.get("x-content-type-options")).toBe("nosniff");
    expect(logo.headers.get("content-security-policy")).toBe("default-src 'none'");
    expect(logo.headers.get("x-robots-tag")).toContain("noindex");
    expect((await open(`/brand-logos/${row?.card}`)).headers.get("content-type")).toBe("image/jpeg");
  });

  it("is refused unless both files are really the pictures we redraw, whatever their names say", async () => {
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>".padEnd(200));
    const page = new TextEncoder().encode("<!DOCTYPE html><script>alert(1)</script>".padEnd(200));
    const hostile = {
      "an SVG": { ...FILES, logo: svg },
      "a page": { ...FILES, logo: page },
      "a page as the link picture": { ...FILES, card: page },
      "a WebP, which mail apps can't show": { ...FILES, logo: webpBytes(300, 80) },
      "too many bytes": { ...FILES, logo: pngBytes(300, 80, LOGO_MAX_BYTES + 1) },
      "too many bytes in the link picture": { ...FILES, card: jpegBytes(1200, 630, CARD_MAX_BYTES + 1) },
      "too wide": { ...FILES, logo: pngBytes(601, 80) },
      "too tall": { ...FILES, logo: pngBytes(300, 241) },
      "no size": { ...FILES, logo: pngBytes(0, 80) },
      "a huge size": { ...FILES, logo: pngBytes(0xffffffff, 0xffffffff) },
      "a link picture of another size": { ...FILES, card: jpegBytes(600, 315) },
      "a PNG link picture": { ...FILES, card: pngBytes(1200, 630) },
      "no link picture": { logo: FILES.logo },
      "no logo": { card: FILES.card },
    };
    for (const [what, files] of Object.entries(hostile)) {
      const sent = await send("/host/brand", vera, { ...GOOD, ...files });
      expect(sent.status, what).toBe(400);
      expect(sent.text, what).toContain("That logo didn’t come through properly.");
    }
    expect((await send("/host/brand", vera, { ...GOOD, logo: pngBytes(300, 80, 400_000) })).status).toBe(400);
    expect(await rowOf(VERA)).toBeNull();
    expect(await storedFiles()).toEqual([]);
  });

  it("stays when the rest of the brand changes", async () => {
    await send("/host/brand", vera, { ...GOOD, ...FILES });
    const before = await rowOf(VERA);
    await send("/host/brand", vera, { ...GOOD, name: "Vera Lind" });
    expect(await rowOf(VERA)).toEqual({ ...before, name: "Vera Lind" });
  });

  it("deletes the old files when it is replaced, and when it is taken off", async () => {
    await send("/host/brand", vera, { ...GOOD, ...FILES });
    const first = await rowOf(VERA);
    await send("/host/brand", vera, { ...GOOD, logo: jpegBytes(200, 200), card: FILES.card });
    const second = await rowOf(VERA);
    expect(second?.logo).toMatch(/-200x200\.jpg$/);
    expect(await storedFiles()).toEqual([second?.logo, second?.card].sort());
    expect((await open(`/brand-logos/${first?.logo}`)).status).toBe(404);
    await send("/host/brand", vera, { ...GOOD, "logo-remove": "on" });
    expect(await rowOf(VERA)).toMatchObject({ name: GOOD.name, logo: null, card: null });
    expect(await storedFiles()).toEqual([]);
  });

  it("leaves no stray file and keeps the old logo when saving fails", async () => {
    await send("/host/brand", vera, { ...GOOD, ...FILES });
    const before = await rowOf(VERA);
    const files = await storedFiles();
    await env.DB.prepare("CREATE TRIGGER brand_fails BEFORE UPDATE ON photographer_brands BEGIN SELECT RAISE(ABORT, 'no'); END").run();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const sent = await send("/host/brand", vera, { ...GOOD, ...FILES });
    vi.restoreAllMocks();
    await env.DB.prepare("DROP TRIGGER brand_fails").run();
    expect(sent.status).toBe(500);
    expect(await rowOf(VERA)).toEqual(before);
    expect(await storedFiles()).toEqual(files);
  });

  it("leaves no stray file when only one of the two could be stored", async () => {
    const parsed = await parseBrandForm(formOf({ ...GOOD, ...FILES }));
    if (parsed.kind !== "ok") throw new Error("The form was refused");
    const deleted: string[] = [];
    const put = async (key: string, bytes: Uint8Array) => {
      if (key.endsWith("-card.jpg")) throw new Error("R2 is down");
      return env.PHOTOS.put(key, bytes);
    };
    const remove = async (keys: string[]) => {
      deleted.push(...keys);
      await env.PHOTOS.delete(keys);
    };
    const failing = { ...env, PHOTOS: Object.assign(Object.create(env.PHOTOS), { put, delete: remove }) };
    await expect(saveBrand(failing, VERA, parsed.sent)).rejects.toThrow("R2 is down");
    expect(deleted).toHaveLength(2);
    expect(await storedFiles()).toEqual([]);
    expect(await rowOf(VERA)).toBeNull();
  });

  it("can't be used to read anything else in the bucket", async () => {
    await env.PHOTOS.put("events/1/secret/original", "secret");
    await env.PHOTOS.put(`brands/${"b7".repeat(16)}`, "old logo");
    await env.PHOTOS.put(`brand-logos/${"c1".repeat(16)}-10x10.png`, "not live");
    for (const path of ["events/1/secret/original", "../events/1/secret/original", "..%2Fevents%2F1%2Fsecret%2Foriginal", `../brands/${"b7".repeat(16)}`, "b7".repeat(16), `${"c1".repeat(16)}-10x10.png`, "", "%00"]) {
      expect((await open(`/brand-logos/${path}`)).status, path).toBe(404);
    }
  });
});

describe("removing a brand", () => {
  it("deletes the row and both files", async () => {
    await send("/host/brand", vera, { ...GOOD, ...FILES });
    await saveRow(OTHER, { name: "Other Studio" });
    expect((await send("/host/brand/remove", vera)).location).toBe("/host/brand?done=removed");
    expect(await rowOf(VERA)).toBeNull();
    expect(await storedFiles()).toEqual([]);
    expect(await rowOf(OTHER)).toMatchObject({ name: "Other Studio" });
  });

  it("is promised on the privacy page", async () => {
    const { text } = await open("/privacy");
    expect(text).toContain("A photographer’s brand, if they set one up: their business name, logo, colour and website.");
    expect(text).toContain("They can remove it at any time, and we then delete it, with the logo’s files.");
  });
});

describe("finding the page", () => {
  it("is linked from the host's events and from a personal event's Look page", async () => {
    const { id } = await makeEvent(VERA);
    expect((await open("/host", vera)).text).toContain('<a href="/host/brand">Your brand</a>');
    expect((await open(`/host/events/${id}/guest-page`, vera)).text).toContain(`href="/host/brand?event=${id}"`);
  });
});
