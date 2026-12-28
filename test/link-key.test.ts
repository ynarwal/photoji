import { describe, expect, it } from "vitest";
import { KEY_IN_HASH } from "../src/core/face-key";
import { isEventLink, LinkKey } from "../src/client/_link-key";

const TOKEN = "0123456789abcdef0123456789abcdef";
const LINK = `https://photos.example.com/e/${TOKEN}`;
const TEXT = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";

const known = () => LinkKey.read(TEXT)!;

describe("an event's key", () => {
  it("is 256 random bits, different every time", () => {
    const texts = Array.from({ length: 50 }, () => LinkKey.create().toStore());
    expect(new Set(texts).size).toBe(50);
    for (const text of texts) expect(text).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("goes after the # of a link, where browsers keep it to themselves", () => {
    const full = known().addTo(LINK);
    expect(full).toBe(`${LINK}#k=${TEXT}`);
    const { pathname, search, hash } = new URL(full);
    expect(pathname + search).not.toContain(TEXT);
    expect(hash).toBe(`#k=${TEXT}`);
  });

  it("is read back from the link it was put on", () => {
    expect(LinkKey.fromLink(known().addTo(LINK))?.toStore()).toBe(TEXT);
    expect(LinkKey.fromLink(` ${known().addTo(LINK)}\n`)?.toStore()).toBe(TEXT);
  });

  it.each([
    ["no fragment", LINK],
    ["another fragment", `${LINK}#found`],
    ["a key that is too short", `${LINK}#k=${TEXT.slice(1)}`],
    ["a key that is too long", `${LINK}#k=${TEXT}A`],
    ["letters no key has", `${LINK}#k=${TEXT.slice(1)}+`],
    ["a key in the query, which servers see", `${LINK}?k=${TEXT}`],
    ["a longer name ending in k", `${LINK}#link=${TEXT}`],
    ["nothing", ""],
  ])("finds no key in a link with %s", (_, link) => {
    expect(LinkKey.fromLink(link)).toBeNull();
  });

  it("is found next to the tab a link opens", () => {
    expect(KEY_IN_HASH.exec(`#found&k=${TEXT}`)?.[1]).toBe(TEXT);
    expect(KEY_IN_HASH.exec(`#k=${TEXT}&found`)?.[1]).toBe(TEXT);
  });

  it("is refused when what was stored isn't a key", () => {
    expect(LinkKey.read(null)).toBeNull();
    expect(LinkKey.read("")).toBeNull();
    expect(LinkKey.read(`${TEXT}=`)).toBeNull();
    expect(LinkKey.read(`#k=${TEXT}`)).toBeNull();
  });

  it("can't end up in a request by accident", () => {
    const key = known();
    expect(JSON.stringify({ key })).not.toContain(TEXT);
    expect(`${key}`).not.toContain(TEXT);
    expect(Object.values(key)).toEqual([]);
    expect(new URLSearchParams({ key: String(key) }).toString()).not.toContain(TEXT);
  });
});

describe("the id the server knows a key by", () => {
  it("is the same for the same key and different for another", async () => {
    expect(await known().id()).toBe(await known().id());
    expect(await LinkKey.create().id()).not.toBe(await known().id());
  });

  it("is a 128-bit hash with its own label, so it is not a plain hash of the key and holds none of it", async () => {
    const id = await known().id();
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    const bytes = Uint8Array.from({ length: 32 }, (_, i) => i);
    const plain = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    expect(id).not.toBe([...plain.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join(""));
    expect(id).toBe("23451a2dedc98b21ea7998aab6e23a22");
  });
});

it("gives face code a key that can't be read back out", async () => {
  const cipher = await known().cipher();
  expect(cipher.extractable).toBe(false);
  expect(cipher.algorithm).toMatchObject({ name: "AES-GCM", length: 256 });
  expect([...cipher.usages].sort()).toEqual(["decrypt", "encrypt"]);
});

describe("which links get the key", () => {
  it.each([LINK, `${LINK}/slideshow`])("%s is the event's own", (link) => {
    expect(isEventLink(link, TOKEN)).toBe(true);
  });

  it.each([`https://photos.example.com/e/${"f".repeat(32)}`, `${LINK}/photos.zip`, `${LINK}?preview=1`, `${LINK}#photo-1`, "https://photos.example.com/", ""])("%s is not", (link) => {
    expect(isEventLink(link, TOKEN)).toBe(false);
  });
});
