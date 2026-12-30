import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { servedStylesheet } from "../src";
import { MORE_OPTIONS } from "../src/core/setting";
import { flagPhotosSetting } from "../src/features/ai-check/views";
import { facesSetting } from "../src/features/faces/views";
import { newEventPage } from "../src/features/host-home/new-event";
import { HOST_HOME_STYLESHEET_CSS } from "../src/features/host-home/views";
import { bookingSetting } from "../src/features/leads/views";
import { notificationsSetting } from "../src/features/notifications/views";
import { revealSetting } from "../src/features/reveal/views";
import { STATS_ICON } from "../src/icons";

const ORIGIN = "https://example.com";
const HOST = "more-options@example.com";
const COOKIE = "session=more-options";
const NEW_EVENT_DEFAULTS = "just_me = 1, faces_enabled = 1, plan = 'guests_25'";

async function hash(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function makeEvent(settings = ""): Promise<number> {
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hash("more-options"), HOST, Date.now() + 3600_000).run();
  const id = await env.DB.prepare("INSERT INTO events (host_email, name, event_date, share_token, created_at) VALUES (?, 'Options', '2030-06-01', ?, ?) RETURNING id")
    .bind(HOST, crypto.randomUUID().replaceAll("-", ""), Date.now())
    .first<number>("id");
  if (id === null) throw new Error("The test event wasn't saved");
  await env.DB.prepare(`UPDATE events SET ${NEW_EVENT_DEFAULTS} WHERE id = ?`).bind(id).run();
  if (settings) await env.DB.prepare(`UPDATE events SET ${settings} WHERE id = ?`).bind(id).run();
  return id;
}

const get = async (path: string) => (await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie: COOKIE } })).text();
const eventPage = (id: number, page = "") => get(`/host/events/${id}${page}`);

const switchedOn = (html: string) => /<div id="switched-on" tabindex="-1">(.*?)<\/div>(?=<div class="sharecard upgrade-card")/s.exec(html)?.[1];
const linesIn = (html: string) =>
  [...html.matchAll(/<button [^>]*data-sheet="([^"]+)"[^>]*>(.*?)<\/button>/gs)].map(([, sheet, inside = ""]) => `${sheet}: ${inside.replace(/<svg.*?<\/svg>/gs, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}`);

describe("the event's first page", () => {
  it("has no extras on a new event", async () => {
    const html = await eventPage(await makeEvent());
    expect(html).toContain('id="add-photos"');
    expect(switchedOn(html)).toBe("");
    const beforeSheets = html.slice(html.indexOf('<section class="event">'), html.indexOf('<div id="settings-sheets">'));
    for (const extra of ["Slideshow", "Before the day", "Likes and comments", "Let guests add photos", "Who can join", "Stats"]) expect(beforeSheets, extra).not.toContain(extra);
  });

  for (const [settings, line] of [
    ["just_me = 0", "just-me-sheet: Let guests add photos On"],
    ["password_hash = 'x'", "join-sheet: Who can join Password"],
    ["invite_only = 1", "join-sheet: Who can join Invite-only"],
    ["reveal_mode = 'never'", "reveal-sheet: When guests see photos Only me"],
    ["just_me = 0, approval_required = 1", "approval-sheet: Approve photos first On"],
    ["just_me = 0, flag_photos = 1", "flag-photos-sheet: Flag inappropriate photos On"],
    ["booking_name = 'Vera', booking_shown = 1", "booking-sheet: Book button On"],
  ] as const) {
    it(`says so when an event has ${settings}, and the line opens that setting`, async () => {
      const html = await eventPage(await makeEvent(settings));
      expect(linesIn(switchedOn(html) ?? "")).toContain(line);
      expect(html).toContain(`<dialog id="${line.split(":")[0]}"`);
      expect(switchedOn(html)).not.toContain('class="hint"');
    });
  }

  it("keeps photos waiting for approval above everything, and their list above the extras", async () => {
    const id = await makeEvent("just_me = 0, approval_required = 1");
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, 'Ann', 'image/jpeg', 1, 0)").bind(crypto.randomUUID(), id).run();
    const html = await eventPage(id);
    const order = ["1</b> waiting for you to review", 'id="add-photos"', 'id="share"', 'id="to-review"', 'id="switched-on"'].map((text) => html.indexOf(text));
    expect(order.every((at) => at > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("doesn't ask for photos once the studio plan has ended", async () => {
    expect(await eventPage(await makeEvent("plan = 'studio'"))).not.toContain('id="add-photos"');
  });
});

describe("More options", () => {
  it("lists every extra once, with the slideshow and the stats last", async () => {
    const html = await eventPage(await makeEvent("just_me = 0"), "/settings");
    const card = html.slice(html.indexOf('id="settings-card"'), html.indexOf('id="checklist"'));
    const titles = [...card.matchAll(/<span class="title">([^<]+)<\/span>/g)].map((match) => match[1]);
    expect(titles).toEqual(["Extend by 30 days", "Who can join", "When guests see photos", "Approve photos first", "Flag inappropriate photos", "Let guests find photos they’re in", "Book button", "Notify me about new photos", "Likes and comments", "Let guests add photos", "Slideshow", "Stats"]);
    expect(STATS_ICON).toMatch(/^<svg /);
    expect(card).toContain(STATS_ICON);
  });

  it("puts the event's key in the slideshow's QR code, but leaves making one to the first page", async () => {
    const id = await makeEvent();
    const keyScript = /<script type="module" id="event-links"[^>]*>/;
    expect(keyScript.exec(await eventPage(id))?.[0]).toContain("data-makes-key");
    const onMoreOptions = keyScript.exec(await eventPage(id, "/settings"))?.[0];
    expect(onMoreOptions).toBeDefined();
    expect(onMoreOptions).not.toContain("data-makes-key");
  });

  it("only lists an extra on the first page when it isn't on for every new event", () => {
    const isOn = { reveal: revealSetting({ reveal_mode: "never", reveal_at: null }), flag: flagPhotosSetting(true), book: bookingSetting({ kind: "shown", name: "Vera" }) };
    const isOff = { reveal: revealSetting({ reveal_mode: "now", reveal_at: null }), flag: flagPhotosSetting(false), book: bookingSetting({ kind: "hidden", name: null }), faces: facesSetting(true), notifications: notificationsSetting() };
    expect(Object.values(isOn).map((setting) => setting.isExtraOn)).toEqual([true, true, true]);
    expect(Object.values(isOff).map((setting) => setting.isExtraOn)).toEqual([false, false, false, false, false]);
  });
});

describe("New event", () => {
  const groupIn = (html: string) => /<details class="more-options"( open(?:="")?)?>(.*?)<\/details>/s.exec(html);
  const blank = { name: "", date: "", endDate: "", site: "personal", guestsCanAdd: false };
  const formWith = async (form: Parameters<typeof newEventPage>[0]) => groupIn(await (await newEventPage(form)).text());

  it("asks for a name and a date, with the rest closed under More options", async () => {
    await makeEvent();
    for (const html of [await get("/host/new"), await (await newEventPage()).text(), (await get("/host")).split('<dialog id="new-sheet"')[1] ?? ""]) {
      const [group = "", isOpen, inside = ""] = groupIn(html) ?? [];
      expect(isOpen).toBeUndefined();
      expect(inside).toMatch(new RegExp(`^<summary>${MORE_OPTIONS}<svg`));
      expect([...inside.matchAll(/<input [^>]*name="([^"]+)"/g)].map((match) => match[1])).toEqual(["end_date", "mode"]);
      const form = html.slice(html.indexOf('action="/host"')).split("</form>")[0]!;
      expect([...form.replace(group, "").matchAll(/<input [^>]*name="([^"]+)"/g)].map((match) => match[1])).toEqual(["name", "date"]);
    }
  });

  it("opens the group when a refused form has something in it to see", async () => {
    expect((await formWith({ values: { ...blank, guestsCanAdd: true } }))?.[1]).toBeDefined();
    expect((await formWith({ values: { ...blank, endDate: "2030-06-03" } }))?.[1]).toBeDefined();
    const refused = await formWith({ error: "The last day is before the first.", field: "end_date", values: blank });
    expect(refused?.[1]).toBeDefined();
    expect(refused?.[2]).toContain('id="end-date-error"');
    expect((await formWith({ error: "Give it a name.", field: "name", values: blank }))?.[1]).toBeUndefined();
  });

  it("shows one hint in an empty date field on a touch screen, and the browser's own once it is being typed in", () => {
    const rules = `@media (pointer: coarse), (hover: none) {
  input[type="date"]:required:invalid:not(:focus)::-webkit-datetime-edit { opacity: 0; }
  label:has(> input[type="date"]:required:invalid:focus)::after { content: none; }
}`;
    expect(HOST_HOME_STYLESHEET_CSS).toContain(rules);
    const { css } = servedStylesheet();
    expect(css.indexOf("::-webkit-datetime-edit")).toBeGreaterThan(css.indexOf('content: "Choose a date"'));
  });
});
