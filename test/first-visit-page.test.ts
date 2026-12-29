import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeAll, expect, it } from "vitest";
import { servedStylesheet } from "../src";
import { largeEvent, type LargeEvent } from "./large-event";

const { url: STYLESHEET_URL, css: STYLESHEET_CSS } = servedStylesheet();
// 29,281 bytes gzipped on 2026-12-24, plus 10%. On a slow connection this is most of the wait for the first paint.
const FIRST_VISIT_BUDGET_BYTES = 32_200;

let event: LargeEvent;
beforeAll(async () => {
  event = await largeEvent();
});

function open(headers: Record<string, string>, { token }: LargeEvent = event): Promise<Response> {
  return exports.default.fetch(`https://example.com/e/${token}`, { headers });
}

async function photographersEvent(): Promise<LargeEvent> {
  const large = await largeEvent("plan = 'guests_100', just_me = 1, faces_enabled = 1, booking_name = 'Vera Lind Photography', booking_shown = 1");
  await env.DB.prepare(
    "INSERT INTO photographer_brands (email, name, colour, website, logo, card) SELECT host_email, 'Vera Lind Photography', '#7a1f3d', 'https://veralind.example/weddings', ?, ? FROM events WHERE id = ?",
  )
    .bind(crypto.randomUUID(), crypto.randomUUID(), large.id)
    .run();
  return large;
}

const stylesCookie = (response: Response) => response.headers.getSetCookie().find((cookie) => cookie.startsWith("styles="));

async function gzippedBytes(text: string): Promise<number> {
  return (await new Response(new Response(text).body!.pipeThrough(new CompressionStream("gzip"))).arrayBuffer()).byteLength;
}

it("carries every style inside the page the first time a browser opens it, so no file holds back the first paint", async () => {
  const response = await open({ "sec-fetch-dest": "document" });
  const html = await response.text();
  expect(html).toContain(`<style>${STYLESHEET_CSS}</style>`);
  expect(html).not.toContain('<link rel="stylesheet"');
  expect(html.slice(0, html.indexOf("</head>"))).not.toMatch(/<script src=/);
  expect(await gzippedBytes(html)).toBeLessThanOrEqual(FIRST_VISIT_BUDGET_BYTES);
});

it("fits a photographer's event in the same budget, with their brand, the Book button and the selfie first", async () => {
  const html = await (await open({ "sec-fetch-dest": "document" }, await photographersEvent())).text();
  expect(html).toContain("Find your photos");
  expect(html).toContain("Vera Lind Photography");
  expect(html).toContain(`<style>${STYLESHEET_CSS}</style>`);
  expect(html.match(/<img[^>]*class="thumb"[^>]*>/g)!.length).toBeGreaterThan(12);
  expect(await gzippedBytes(html)).toBeLessThanOrEqual(FIRST_VISIT_BUDGET_BYTES);
});

it("links the stylesheet on later visits, until a new version of it", async () => {
  const cookie = stylesCookie(await open({ "sec-fetch-dest": "document" }))!.split(";")[0]!;
  const later = await open({ "sec-fetch-dest": "document", cookie });
  expect(stylesCookie(later)).toBeUndefined();
  const html = await later.text();
  expect(html).toContain(`<link rel="stylesheet" href="${STYLESHEET_URL}">`);
  expect(html).not.toContain(STYLESHEET_CSS);
  expect(await (await open({ "sec-fetch-dest": "document", cookie: "styles=00000000" })).text()).toContain(STYLESHEET_CSS);
});

it("links the stylesheet for anything but a browser opening the page, such as a chat app's link preview", async () => {
  const response = await open({});
  expect(stylesCookie(response)).toBeUndefined();
  expect(await response.text()).toContain(`<link rel="stylesheet" href="${STYLESHEET_URL}">`);
});

it("asks for only the first row of photos straight away, so a slow connection shows them sooner", async () => {
  const html = await (await open({ "sec-fetch-dest": "document" })).text();
  const thumbs = html.match(/<img[^>]*class="thumb"[^>]*>/g)!;
  expect(thumbs.length).toBeGreaterThan(12);
  expect(thumbs.map((thumb) => thumb.includes('loading="eager"')).lastIndexOf(true)).toBe(2);
});
