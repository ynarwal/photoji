import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { HostEventPageParts } from "../src/core/feature";
import { findSignedInHost, type OwnedEvent } from "../src/core/queries";
import type { HostPage } from "../src/core/host-pages";
import type { Setting } from "../src/core/setting";
import { faces } from "../src/features/faces";
import { renderHostEventPage } from "../src/features/host-event-page/routes";
import { SettingRow } from "../src/features/host-event-page/setting-row";
import { invites } from "../src/features/invites";
import { photoReview } from "../src/features/photo-review";
import { UPGRADE_CSS, plans } from "../src/features/plans";
import { reveal } from "../src/features/reveal";

const HOST = "host-parts@example.com";
const SESSION_HASH = "host-parts-session";
const LATER = Date.now() + 86_400_000;
const PARTS = [invites, reveal].flatMap((feature) => feature.hostEventPage ?? []);
const MAX_ROUND_TRIPS = 2;
const STATS_STATEMENTS = 5;

type EventOptions = { justMe?: boolean; inviteOnly?: boolean; revealAt?: number };

async function makeEvent(plan: string, options: EventOptions = {}): Promise<OwnedEvent> {
  const row = await env.DB.prepare(
    "INSERT INTO events (host_email, name, event_date, share_token, created_at, plan, just_me, invite_only, reveal_mode, reveal_at) VALUES (?, 'Parts', '2030-06-01', ?, ?, ?, ?, ?, ?, ?) RETURNING id",
  )
    .bind(HOST, crypto.randomUUID().replace(/-/g, ""), Date.now(), plan, options.justMe ? 1 : 0, options.inviteOnly ? 1 : 0, options.revealAt ? "at" : "now", options.revealAt ?? null)
    .first<{ id: number }>();
  await env.DB.prepare("INSERT OR IGNORE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(SESSION_HASH, HOST, LATER).run();
  const host = await findSignedInHost(env, SESSION_HASH, String(row!.id));
  if (!host?.event) throw new Error("The test event wasn't saved");
  return host.event;
}

async function invite(eventId: number, email: string, at: number) {
  await env.DB.prepare("INSERT INTO invites (event_id, email, token, created_at) VALUES (?, ?, ?, ?)").bind(eventId, email, crypto.randomUUID().replace(/-/g, ""), at).run();
}

async function addPhotos(eventId: number, count: number) {
  await env.DB.prepare(
    `WITH RECURSIVE seq(n) AS (SELECT 1 WHERE ?1 > 0 UNION ALL SELECT n + 1 FROM seq WHERE n < ?1)
      INSERT INTO photos (id, event_id, guest_name, content_type, created_at) SELECT lower(hex(randomblob(16))), ?2, 'Zoe', 'image/jpeg', 1 FROM seq`,
  )
    .bind(count, eventId)
    .run();
}

function rowOf(setting: Setting | null | undefined): string | undefined {
  return setting ? String(SettingRow({ setting })) : undefined;
}

async function renderSpots(parts: HostEventPageParts, event: OwnedEvent) {
  const load = parts.load!(env, event);
  if (!load) throw new Error("The part added no statement");
  const [result] = await env.DB.batch([load.statement]);
  const spots = load.render(result!);
  return { joinSheetSection: spots.joinSheetSection === undefined ? undefined : String(spots.joinSheetSection) };
}

async function signIn(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(hash, HOST, Date.now() + 3600_000).run();
  return `session=${token}`;
}

function countRoundTrips(db: D1Database, counter: { trips: number; batches: number[] }): D1Database {
  const countedMethods = ["first", "all", "run", "raw"];
  const wrapStatement = (statement: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(statement, {
      get(target, property) {
        const value = Reflect.get(target, property);
        if (property === "bind") return (...args: unknown[]) => wrapStatement(target.bind(...args));
        if (typeof property === "string" && countedMethods.includes(property)) {
          return (...args: unknown[]) => {
            counter.trips += 1;
            return value.apply(target, args);
          };
        }
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  return new Proxy(db, {
    get(target, property) {
      if (property === "prepare") return (sql: string) => wrapStatement(target.prepare(sql));
      if (property === "batch") {
        return (statements: D1PreparedStatement[]) => {
          counter.trips += 1;
          counter.batches.push(statements.length);
          return target.batch(statements);
        };
      }
      const value = Reflect.get(target, property);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

describe("host event page parts", () => {
  it("lets invites list the invited guests in the Who can join sheet, only for an invite-only event", async () => {
    const open = await makeEvent("guests_50");
    const closed = await makeEvent("guests_50", { inviteOnly: true });
    await invite(closed.id, "zed@example.com", 1);
    await invite(closed.id, "amy@example.com", 2);

    const spots = await renderSpots(invites.hostEventPage!, closed);

    expect(invites.hostEventPage!.load!(env, open)).toBeNull();
    expect(spots.joinSheetSection).toContain('class="invite-add"');
    expect(spots.joinSheetSection!.indexOf("zed@example.com")).toBeLessThan(spots.joinSheetSection!.indexOf("amy@example.com"));
  });

  it("lets reveal add its row and sheet after Who can join, for an event with paid features or one refunded while photos were still hidden", async () => {
    const paid = await makeEvent("guests_50", { revealAt: LATER });
    const beforePricing = await makeEvent("before_pricing");
    const free = await makeEvent("free");
    const refunded = await makeEvent("free", { revealAt: LATER });
    const part = reveal.hostEventPage!;

    expect(part.css).toContain("form.reveal fieldset.mode .reveal-time");
    expect(rowOf(part.settingAfterJoin!(paid))).toContain(`<span class="value"><time datetime="${new Date(LATER).toISOString()}" data-reveal-time="">`);
    expect(String(part.sheetAfterJoin!(paid))).toContain('<dialog id="reveal-sheet" class="sheet" aria-labelledby="reveal-sheet-title">');
    expect(rowOf(part.settingAfterJoin!(beforePricing))).toContain('<span class="value">Right away</span>');
    expect(String(part.sheetAfterJoin!(beforePricing))).toContain('<form method="post" action="/host/events/');
    expect(part.settingAfterJoin!(free)).toBeNull();
    expect(part.sheetAfterJoin!(free)).toBeNull();
    expect(rowOf(part.settingAfterJoin!(refunded))).toContain("data-reveal-time");
    expect(String(part.sheetAfterJoin!(refunded))).toContain('<dialog id="reveal-sheet"');
  });

  it("lets faces add its row before the guest uploads row and its sheet before that sheet, whoever adds the photos", async () => {
    const event = await makeEvent("free");
    const justMe = await makeEvent("free", { justMe: true });
    const part = faces.hostEventPage!;
    const render = async (parts: HostEventPageParts[]) => (await renderHostEventPage(new Request(`https://example.com/host/events/${event.id}/settings`), env, event, parts, "settings")).text();

    expect(rowOf(part.settingBeforeJustMe!(event))).toContain('<span class="value">Off</span>');
    expect(String(part.sheetBeforeJustMe!(event))).toContain(`<form method="post" action="/host/events/${event.id}/faces" class="faces">`);
    expect(rowOf(part.settingBeforeJustMe!(justMe))).toContain('<span class="value">Off</span>');
    expect(String(part.sheetBeforeJustMe!(justMe))).toContain(`<form method="post" action="/host/events/${justMe.id}/faces" class="faces">`);
    expect(await render(PARTS)).not.toContain("faces-sheet");
    const html = await render([...PARTS, part]);
    expect(html.indexOf('data-sheet="faces-sheet"')).toBeLessThan(html.indexOf('data-sheet="just-me-sheet"'));
    expect(html.indexOf('<dialog id="faces-sheet"')).toBeLessThan(html.indexOf('<dialog id="just-me-sheet"'));
    expect(html.indexOf('<dialog id="faces-sheet"')).toBeGreaterThan(0);
  });

  const planSpots = async (event: OwnedEvent) => {
    const load = plans.hostEventPage!.load!(env, event)!;
    const [result] = await env.DB.batch([load.statement]);
    return load.render(result!);
  };

  it("lets plans add the plan card after the checklist, and its sheet, opened by the upgrade link", async () => {
    const free = await makeEvent("free");
    const part = plans.hostEventPage!;
    const spots = [await planSpots(free)];
    const page = new URL(`https://example.com/host/events/${free.id}`);
    const upgradeLink = new URL(`https://example.com/host/events/${free.id}/upgrade`);

    expect(part.css).toBe(UPGRADE_CSS);
    expect(String(part.cardAfterChecklist!(free, page, undefined, spots))).toContain('<button type="button" class="secondary" id="upgrade" data-sheet="upgrade-sheet">');
    expect(part.cardAfterHeader!(free, page, undefined, spots)).toBeNull();
    expect(String(part.sheet!(free, page, undefined, spots))).toContain('<dialog id="upgrade-sheet" class="sheet" aria-labelledby="upgrade-title">');
    expect(String(part.sheet!(free, upgradeLink, undefined, spots))).toContain('<dialog id="upgrade-sheet" class="sheet" aria-labelledby="upgrade-title" data-open-on-load="">');
  });

  it("lets plans lead the page with its card when the photographer is back from paying, or the event is filling up", async () => {
    const free = await makeEvent("free");
    const part = plans.hostEventPage!;
    const page = new URL(`https://example.com/host/events/${free.id}`);
    const fromCheckout = new URL(`${page}?checkout=done`);
    const empty = [await planSpots(free)];
    expect(String(part.cardAfterHeader!(free, fromCheckout, undefined, empty))).toContain('id="payment-confirming"');
    expect(part.cardAfterChecklist!(free, fromCheckout, undefined, empty)).toBeNull();

    await addPhotos(free.id, 159);
    expect(part.cardAfterHeader!(free, page, undefined, [await planSpots(free)])).toBeNull();
    await addPhotos(free.id, 1);
    const filling = [await planSpots(free)];
    expect(String(part.cardAfterHeader!(free, page, undefined, filling))).toContain('id="upgrade"');
    expect(part.cardAfterChecklist!(free, page, undefined, filling)).toBeNull();
  });

  it("lets plans sell nothing on a paid event, and show nothing on one from before pricing", async () => {
    const part = plans.hostEventPage!;
    const paid = await makeEvent("paid");
    const legacy = await makeEvent("before_pricing");
    const pageOf = ({ id }: OwnedEvent) => new URL(`https://example.com/host/events/${id}`);
    const card = String(part.cardAfterChecklist!(paid, pageOf(paid), undefined, [await planSpots(paid)]));
    expect(card).toContain("there’s nothing more to pay");
    expect(card).not.toContain("<button");
    expect(part.sheet!(paid, pageOf(paid), undefined, [await planSpots(paid)])).toBeNull();
    for (const spot of [part.cardAfterHeader!, part.cardAfterChecklist!]) expect(spot(legacy, pageOf(legacy), undefined, [await planSpots(legacy)])).toBeNull();
  });

  it("shows the full notice near the top of the page, with the sheet that makes room", async () => {
    const event = await makeEvent("free");
    await addPhotos(event.id, 200);
    const cookie = await signIn("host-full-token");
    const html = await (await exports.default.fetch(`https://example.com/host/events/${event.id}`, { headers: { cookie } })).text();
    const card = html.indexOf('id="photos-full"');
    expect(card).toBeGreaterThan(html.indexOf('class="event-header"'));
    expect(card).toBeLessThan(html.indexOf('id="share"'));
    expect(html.split('id="photos-full"')).toHaveLength(2);
    expect(html).toContain('<dialog id="upgrade-sheet"');
  });

  it("lets photo review list photos waiting and reported, each in order, from one statement in the page's batch", async () => {
    const event = await makeEvent("free");
    const empty = await makeEvent("free");
    await addPhoto(event.id, "waiting-2", "Bea", 20, { approved: 0 });
    await addPhoto(event.id, "waiting-1", "Al", 10, { approved: 0 });
    await addPhoto(event.id, "reported-1", "Di", 5);
    await addPhoto(event.id, "reported-2", "Ed", 6);
    await report(event.id, "reported-2", 40);
    await report(event.id, "reported-1", 50);
    await report(event.id, "reported-1", 60);
    await report(event.id, "waiting-1", 70, 80);

    const spots = await renderReviewSpots(event);
    const top = spots.cardAfterHeader;
    const after = spots.cardAfterShare;
    const sheets = spots.sheetAtEnd;

    expect(top).toMatch(/^<a id="review-link" href="#to-review"><span><b>2<\/b> waiting for you to review<\/span>/);
    expect(top).toContain("Reported by guests (2)");
    expect(top.indexOf("Ed")).toBeLessThan(top.indexOf("Di"));
    expect(top).not.toContain("Al");
    expect(after).toContain("To review (2)");
    expect(after.indexOf("Al")).toBeLessThan(after.indexOf("Bea"));
    expect(sheets).toContain('<dialog id="review-sheet"');
    expect(sheets).toContain('<dialog id="review-delete-sheet"');
    const none = await renderReviewSpots(empty);
    expect(none.cardAfterHeader + none.cardAfterShare + none.sheetAtEnd).not.toContain("<");
  });

  it("places photo review's reported card after the guest count, its review cards after sharing and its sheets at the end", async () => {
    const event = await makeEvent("free");
    await addPhoto(event.id, "waiting", "Al", 10, { approved: 0 });
    await addPhoto(event.id, "reported", "Di", 5);
    await report(event.id, "reported", 40);
    const cookie = await signIn("host-review-token");

    const html = await (await exports.default.fetch(`https://example.com/host/events/${event.id}`, { headers: { cookie } })).text();
    const settings = await (await exports.default.fetch(`https://example.com/host/events/${event.id}/settings`, { headers: { cookie } })).text();
    const sheets = ['<dialog id="qr-sheet"', '<dialog id="review-sheet"', '<dialog id="upgrade-sheet"'];
    const pages: [string, string[]][] = [
      [html, ['class="event-header"', 'class="card review reported"', 'class="sharecard"', 'class="card review"', ...sheets]],
      [settings, ['id="settings-card"', ...sheets]],
    ];
    for (const [body, order] of pages) {
      const indexes = order.map((text) => body.indexOf(text));
      expect(indexes.every((index) => index > 0)).toBe(true);
      expect([...indexes].sort((a, b) => a - b)).toEqual(indexes);
    }
    expect(html).not.toContain('id="settings-card"');
    expect(settings).not.toContain('class="card review');
  });
});

async function addPhoto(eventId: number, id: string, guest: string, at: number, flags: { approved?: number } = {}) {
  await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at, approved) VALUES (?, ?, ?, 'image/jpeg', ?, ?)")
    .bind(`${eventId}-${id}`, eventId, guest, at, flags.approved ?? 1)
    .run();
}

async function report(eventId: number, photoId: string, at: number, resolvedAt: number | null = null) {
  await env.DB.prepare("INSERT INTO photo_reports (photo_id, guest_id, created_at, resolved_at) VALUES (?, ?, ?, ?)").bind(`${eventId}-${photoId}`, crypto.randomUUID(), at, resolvedAt).run();
}

async function renderReviewSpots(event: OwnedEvent) {
  const load = photoReview.hostEventPage!.load!(env, event)!;
  const [result] = await env.DB.batch([load.statement]);
  const spots = load.render(result!);
  return { cardAfterHeader: String(spots.cardAfterHeader), cardAfterShare: String(spots.cardAfterShare), sheetAtEnd: String(spots.sheetAtEnd) };
}

describe("the host event page with parts", () => {
  it("places the invites and reveal parts where the page put them, with their styles before the upgrade's", async () => {
    const event = await makeEvent("guests_50", { inviteOnly: true, revealAt: LATER });
    await invite(event.id, "amy@example.com", 1);
    const cookie = await signIn("host-parts-token");

    const pageAt = async (path: string) => (await exports.default.fetch(`https://example.com/host/events/${event.id}${path}`, { headers: { cookie } })).text();
    const share = await pageAt("");
    const guestPage = await pageAt("/guest-page");
    const settings = await pageAt("/settings");
    const inOrder = (html: string, texts: string[]) => texts.map((text) => html.indexOf(text)).every((index, i, all) => index > 0 && (i === 0 || index > all[i - 1]!));

    expect(inOrder(share, ['class="event-header"', 'id="add-photos"', 'id="share"', 'id="switched-on"', 'class="sharecard upgrade-card"'])).toBe(true);
    expect(inOrder(share.slice(share.indexOf('id="switched-on"')), ['data-sheet="join-sheet"', 'data-sheet="reveal-sheet"', 'class="sharecard upgrade-card"'])).toBe(true);
    expect(guestPage).toContain('data-sheet="welcome-sheet"');
    expect(settings).toContain('id="settings-card"');
    expect(guestPage).not.toContain('id="settings-card"');
    const settingRows = settings.slice(settings.indexOf('id="settings-card"'), settings.indexOf('id="checklist"'));
    expect(settingRows).not.toContain('data-sheet="welcome-sheet"');
    expect(inOrder(settings, ['data-sheet="join-sheet"', 'data-sheet="reveal-sheet"', 'data-sheet="approval-sheet"'])).toBe(true);
    for (const row of ['data-sheet="join-sheet"', 'data-sheet="reveal-sheet"', 'data-sheet="approval-sheet"']) expect(guestPage).not.toContain(row);
    expect(inOrder(settings, ['<dialog id="welcome-sheet"', '<dialog id="join-sheet"', 'class="invite-add"', "amy@example.com", 'class="protect"', '<dialog id="reveal-sheet"', '<dialog id="approval-sheet"'])).toBe(true);
    expect(inOrder(settings, [reveal.hostEventPage!.css!, UPGRADE_CSS])).toBe(true);
  });

  it("shows the plain guest count in the header, whatever the plan", async () => {
    const event = await makeEvent("free");
    const render = async (parts: HostEventPageParts[]) => {
      const response = await renderHostEventPage(new Request(`https://example.com/host/events/${event.id}`), env, event, parts);
      return /<span class="guest-count">([^<]*)<\/span>/.exec(await response.text())?.[1];
    };

    expect(await render(PARTS)).toBe("0 guests");
    expect(await render([...PARTS, plans.hostEventPage!])).toBe("0 guests");
  });

  it("loads the page in one batch that carries the parts' statements, plus one for the stats", async () => {
    const full = await makeEvent("guests_50", { inviteOnly: true, revealAt: LATER });
    await invite(full.id, "amy@example.com", 1);
    const justMe = await makeEvent("guests_50", { justMe: true });

    const load = async (event: OwnedEvent, page?: HostPage) => {
      const counter = { trips: 0, batches: [] as number[] };
      const request = new Request(`https://example.com/host/events/${event.id}`);
      const response = await renderHostEventPage(request, { ...env, DB: countRoundTrips(env.DB, counter) }, event, PARTS, page);
      expect(response.status).toBe(200);
      await response.text();
      return counter;
    };
    const fullLoad = await load(full);
    const justMeLoad = await load(justMe);

    const statsLoad = await load(full, "stats");
    expect(fullLoad.batches).toEqual([justMeLoad.batches[0]! + 1]);
    expect(statsLoad.batches).toEqual([...fullLoad.batches, STATS_STATEMENTS]);
    expect(statsLoad.trips).toBeLessThanOrEqual(MAX_ROUND_TRIPS);
    expect(fullLoad.trips).toBeLessThanOrEqual(MAX_ROUND_TRIPS);
    expect(justMeLoad.trips).toBe(fullLoad.trips);
  });
});
