import { KEY_IN_HASH } from "../core/face-key";

const KEY_BYTES = 32;
const KEY_TEXT = /^[A-Za-z0-9_-]{43}$/;
const ID_LABEL = "photoji face key id";
const ID_BYTES = 16;
const EVENT_PATH = /^\/e\/([0-9a-f]{32})(?:\/slideshow)?$/;

function toText(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function toBytes(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
}

export class LinkKey {
  readonly #text: string;

  private constructor(text: string) {
    this.#text = text;
  }

  static create(): LinkKey {
    return new LinkKey(toText(crypto.getRandomValues(new Uint8Array(KEY_BYTES))));
  }

  static read(stored: string | null): LinkKey | null {
    return stored !== null && KEY_TEXT.test(stored) ? new LinkKey(stored) : null;
  }

  static fromLink(link: string): LinkKey | null {
    const text = link.trim();
    const hash = text.includes("#") ? text.slice(text.indexOf("#")) : "";
    return LinkKey.read(KEY_IN_HASH.exec(hash)?.[1] ?? null);
  }

  addTo(link: string): string {
    return `${link}#k=${this.#text}`;
  }

  toStore(): string {
    return this.#text;
  }

  async id(): Promise<string> {
    const label = new TextEncoder().encode(ID_LABEL);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array([...label, ...toBytes(this.#text)])));
    return [...digest.slice(0, ID_BYTES)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  cipher(): Promise<CryptoKey> {
    return crypto.subtle.importKey("raw", toBytes(this.#text), "AES-GCM", false, ["encrypt", "decrypt"]);
  }
}

export function isEventLink(link: string, token: string): boolean {
  if (!URL.canParse(link)) return false;
  const { pathname, search, hash } = new URL(link);
  return search === "" && hash === "" && EVENT_PATH.exec(pathname)?.[1] === token;
}
