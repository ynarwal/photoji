import { describe, expect, it } from "vitest";
import { codeOnly } from "../scripts/escape-hatches";
import { KeepLinkKey } from "../src/core/face-key-parts";

type Files = Record<string, string>;

const SOURCE: Files = Object.fromEntries(
  Object.entries(import.meta.glob<string>(["../src/**/*.{ts,tsx}", "!../src/**/*.generated.ts"], { query: "?raw", import: "default", eager: true })).map(([path, source]) => [path.replace("../", ""), source]),
);

// The only files that may touch an event's face key. Adding one is a decision about who can read guests' faces.
const HOLDS_THE_KEY = [
  "src/client/_link-key.ts",
  "src/client/dom/link-key-store.ts",
  "src/client/event-links.ts",
  "src/core/face-key-parts.tsx",
  "src/core/face-key.ts",
  "src/features/faces/client/dom/photo-list.ts",
  "src/features/faces/client/prepare-faces.ts",
];

// These read a link once the key is on it, to copy it, share it or show it.
const READS_THE_FULL_LINK = [
  "src/features/event-page/client/dom/host-share.ts",
  "src/features/event-page/client/dom/photo-link.ts",
  "src/features/host-event-page/client/dom/link-toggle.ts",
  "src/features/host-event-page/client/host-share.ts",
];
// This one also sends requests, so only the e2e spec that records them all watches it.
const READS_IT_AND_SENDS = ["src/features/event-page/client/guest.ts"];
const FULL_LINK = /\bdataset\s*\.\s*(?:link|qrLink)\b|\{[^{}]*\blink\b[^{}]*\}\s*=\s*[^;]*\.\s*dataset\b|\[data-(?:qr-)?link\]/;

const TOUCHES_THE_KEY = /\b(?:LinkKey|linkKeyStore|KEY_IN_HASH|KEY_FROM_LINK_PREFIX)\b/;
const NAMES_THE_KEY = /face-key-(?!parts\b)|[#&?]k=/;
const WAYS_OUT = /\b(?:fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|cookie|postMessage|requestSubmit|submit|console\s*\.\s*(?:log|info|debug)|location\s*\.\s*(?:assign|replace)|open)\s*\(|\bdocument\s*\.\s*cookie\b|\blocation(?:\s*\.\s*href)?\s*=(?!=)|(?<!dataset)\.\s*(?:src|action)\s*=(?!=)/;

function keyProblems(files: Files): string[] {
  return Object.entries(files).flatMap(([path, source]) => {
    const code = codeOnly(source);
    const isKeyFile = TOUCHES_THE_KEY.test(code) || NAMES_THE_KEY.test(source);
    if (!isKeyFile) return [];
    const isKnown = HOLDS_THE_KEY.includes(path) ? [] : [`${path} touches the face key`];
    const wayOut = WAYS_OUT.exec(code);
    return wayOut ? [...isKnown, `${path} holds the face key and could send it: ${wayOut[0]}`] : isKnown;
  });
}

const callers = (method: string) => Object.keys(SOURCE).filter((path) => new RegExp(`\\.${method}\\(`).test(codeOnly(SOURCE[path] ?? "")));

describe("the face key stays in the browser", () => {
  it("is touched only by the files listed here, and none of them can send anything", () => {
    expect(keyProblems(SOURCE)).toEqual([]);
    expect(HOLDS_THE_KEY.filter((path) => !(path in SOURCE))).toEqual([]);
  });

  it("is on the links that five other files read, four of which can't send anything", () => {
    const readers = Object.keys(SOURCE).filter((path) => !HOLDS_THE_KEY.includes(path) && path.includes("client/") && FULL_LINK.test(codeOnly(SOURCE[path] ?? "")));
    expect(readers.sort()).toEqual([...READS_IT_AND_SENDS, ...READS_THE_FULL_LINK].sort());
    expect(READS_THE_FULL_LINK.filter((path) => WAYS_OUT.test(codeOnly(SOURCE[path] ?? "")))).toEqual([]);
  });

  it.each([
    ["src/client/event-links.ts", 'import { LinkKey } from "./_link-key";\nvoid fetch(`/keys/${key.toStore()}`);'],
    ["src/client/event-links.ts", 'import { LinkKey } from "./_link-key";\nnavigator.sendBeacon("/log", key.toStore());'],
    ["src/client/event-links.ts", 'import { LinkKey } from "./_link-key";\ndocument.cookie = key.toStore();'],
    ["src/client/event-links.ts", 'import { LinkKey } from "./_link-key";\nlocation.href = key.addTo("/host");'],
    ["src/client/event-links.ts", 'import { LinkKey } from "./_link-key";\nnew Image().src = key.addTo("/pixel");'],
    ["src/features/albums/client/albums.ts", 'const key = localStorage.getItem("face-key-link-" + token);'],
    ["src/features/albums/routes.ts", 'const key = url.searchParams.get("k"); redirect(`${link}?k=${key}`);'],
  ])("would be caught leaving %s", (path, source) => {
    expect(keyProblems({ [path]: source })).not.toEqual([]);
  });

  it("turns into text in two places only: the browser's storage, and a link or QR code on the page", () => {
    expect(callers("toStore")).toEqual(["src/client/dom/link-key-store.ts"]);
    expect(callers("addTo")).toEqual(["src/client/event-links.ts"]);
  });

  it("is taken out of the address by a script that can't send it either", () => {
    const script = String(KeepLinkKey()).replace(/<\/?script[^>]*>/g, "");
    expect(script).toContain("history.replaceState");
    expect(WAYS_OUT.exec(script)).toBeNull();
  });
});
