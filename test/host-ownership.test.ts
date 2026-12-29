import { describe, expect, it } from "vitest";
import type { EventHost, OwnedEvent } from "../src/core/host-session";

const SOURCE_FILES = import.meta.glob<string>("../src/**/*.{ts,tsx,js}", { query: "?raw", import: "default", eager: true });
const COLUMN = String.raw`(?:[\w"$\{\}]+\.)?"?\bhost_email\b"?`;
const WORDS = String.raw`\b(?:NOT\s+)?(?:IN|LIKE|GLOB|BETWEEN|MATCH|REGEXP)\b|\bIS(?:\s+NOT)?\b(?!\s+(?:NOT\s+)?NULL)`;
const COMPARISON = String.raw`(?:[=!]==?|=|<>|<=|>=|<|>|${WORDS})`;
const BEFORE_COLUMN = String.raw`(?:\(\s*|\b\w+\(\s*|\bSELECT\s+(?:DISTINCT\s+)?)*`;
const AFTER_COLUMN = String.raw`(?:\s*\)|\s+COLLATE\s+\w+)*`;
const IN_A_LIST = String.raw`\([^()]*\bhost_email\b[^()]*\)`;
// host_email compared with anything, on either side, through any alias, in brackets, a function or a list of columns, and across line breaks.
const HOST_COMPARISON = new RegExp(
  [
    `${COLUMN}${AFTER_COLUMN}\\s*${COMPARISON}(?!>)`,
    `(?<!=)${COMPARISON}\\s*${BEFORE_COLUMN}${COLUMN}`,
    `${IN_A_LIST}\\s*${COMPARISON}(?!>)`,
    `\\bUSING\\s*${IN_A_LIST}`,
  ].join("|"),
  "gi",
);

type AllowedQuery = { file: string; query: string; decides: string };
// The only comparisons there may be, each by its full text and used once.
const ALLOWED_QUERIES: AllowedQuery[] = [
  {
    file: "../src/core/queries.ts",
    query: "LEFT JOIN events ON events.id = ? AND (site_id IS NULL AND host_email = signed_in_email OR site_id IN",
    decides: "whether the signed-in person owns the event they opened (ownedEvent)",
  },
  {
    file: "../src/core/queries.ts",
    query: "FROM events WHERE site_id IS NULL AND host_email = (${SIGNED_IN}) OR site_id IN",
    decides: "which events the signed-in person sees on /host",
  },
  {
    file: "../src/core/host-session.ts",
    query: "if (event.site_id === null) return email === event.host_email ? host : null;",
    decides: "whether the signed-in person hosts a personal event's guest page (eventHost)",
  },
  {
    file: "../src/features/notifications/queries.ts",
    query: "AND (e.site_id IS NULL AND e.host_email = s.email OR e.site_id IN (SELECT site_id FROM site_members WHERE email = s.email))",
    decides: "which subscribed devices are still told about an event's new photos",
  },
  {
    file: "../src/core/host-email/queries.ts",
    query: "EXISTS (SELECT 1 FROM site_members WHERE site_members.site_id = events.site_id AND site_members.email = events.host_email) AS creator_runs_it",
    decides: "whether a company event's emails go to its creator, or to the members once the creator has left",
  },
  {
    file: "../src/core/event.ts",
    query: "FROM photographer_brands WHERE photographer_brands.email = ${events}.host_email) END AS brand",
    decides: "whose logo and colours an event wears, and no access",
  },
  {
    file: "../src/features/host-home/queries.ts",
    query:
      "(SELECT COUNT(*) FROM events AS held WHERE held.host_email = new_event.host AND held.site_id IS NULL AND held.plan = 'free'\n            AND COALESCE(held.expires_at, held.created_at + ?12) > new_event.created_at) < ?13 END",
    decides: "whether a host has room for one more free event, and no access",
  },
  {
    file: "../src/features/plans/studio/queries.ts",
    query: "FROM studios WHERE studios.email = events.host_email AND events.site_id IS NULL AND events.plan = 'free' AND studios.works_until > ?1",
    decides: "which of a host's free personal events move to their studio plan, and no access",
  },
];

function hostComparisons(files: Record<string, string>): string[] {
  const found: string[] = [];
  for (const [file, text] of Object.entries(files)) {
    const allowed = ALLOWED_QUERIES.filter((one) => one.file === file).map(({ query }) => ({ start: text.indexOf(query), end: text.indexOf(query) + query.length }));
    for (const match of text.matchAll(HOST_COMPARISON)) {
      const end = match.index + match[0].length;
      const isAllowed = allowed.some((query) => query.start !== -1 && match.index >= query.start && end <= query.end);
      const column = match.index + match[0].toLowerCase().indexOf("host_email");
      if (!isAllowed) found.push(`${file}:${text.slice(0, column).split("\n").length}`);
    }
  }
  return found;
}

describe("host ownership", () => {
  it("compares an event's host only in the queries listed here", () => {
    expect(hostComparisons(SOURCE_FILES)).toEqual([]);
  });

  it.each(ALLOWED_QUERIES)("keeps the query that decides $decides, once, in $file", ({ file, query }) => {
    expect(SOURCE_FILES[file]!.split(query).length - 1).toBe(1);
    expect(hostComparisons({ "../src/sample.ts": query })).toHaveLength(1);
  });

  it("names the file and line of an ownership clause written anywhere else", () => {
    const sample = {
      "../src/sample.ts": 'const a = 1;\nawait env.DB.prepare("UPDATE events SET name = ? WHERE id = ? AND host_email = ?");',
      "../src/core/queries.ts": 'env.DB.prepare("SELECT 1 FROM events WHERE id = ?  AND host_email=?")',
    };
    expect(hostComparisons(sample)).toEqual(["../src/sample.ts:2", "../src/core/queries.ts:1"]);
  });

  it.each([
    "SELECT COUNT(*) FROM events AS held WHERE held.host_email = new_event.host",
    "WHERE new_event.host = held.host_email",
    "WHERE host_email = signed_in_email",
    "WHERE host_email = (SELECT email FROM sessions)",
    "JOIN sessions s ON s.email = e.host_email",
    "WHERE ${events}.host_email = ?1",
    "WHERE ?1 = ${events}.host_email",
    'WHERE "events"."host_email" = ?',
    "WHERE host_email\n      = ?",
    "WHERE ?1 =\n      e.host_email",
    "WHERE host_email == ?",
    "WHERE host_email <> ?",
    "WHERE host_email IS ?",
    "WHERE host_email IS NOT ?1",
    "WHERE host_email LIKE ?",
    "WHERE host_email IN (SELECT email FROM sessions)",
    "WHERE host_email NOT IN (?, ?)",
    "WHERE s.email IN (SELECT host_email FROM events)",
    "WHERE s.email = (SELECT DISTINCT events.host_email FROM events)",
    "WHERE lower(host_email) = lower(?)",
    "WHERE lower(?) = lower(e.host_email)",
    "WHERE host_email COLLATE NOCASE = ?",
    "WHERE (host_email, site_id) = (?, ?)",
    "JOIN hosts USING (host_email)",
    "return email === event.host_email ? host : null;",
    "if (event.host_email !== email) return null;",
  ])("sees %j", (code) => {
    expect(hostComparisons({ "../src/sample.ts": code })).toEqual([expect.stringMatching(/^\.\.\/src\/sample\.ts:\d$/)]);
  });

  it.each([
    "SELECT id, host_email, name FROM events WHERE id = ?1",
    "INSERT INTO events (host_email, name) SELECT ?1, ?2",
    "WHERE host_email IS NOT NULL",
    "const { id, host_email: hostEmail, site_id } = row;",
    "events.map(({ host_email }) => host_email)",
    "events.map((event) => event.host_email)",
    "<small>Made by {event.host_email}</small>",
  ])("leaves %j alone", (code) => {
    expect(hostComparisons({ "../src/sample.ts": code })).toEqual([]);
  });

  it("doesn't let an allowed query excuse another on its line, in another file or in other words", () => {
    const [owned] = ALLOWED_QUERIES;
    const query = owned!.query;
    expect(hostComparisons({ [owned!.file]: `${query} ... OR host_email = ?2` })).toEqual([`${owned!.file}:1`]);
    expect(hostComparisons({ "../src/sample.ts": query })).toEqual(["../src/sample.ts:1"]);
    expect(hostComparisons({ [owned!.file]: query.replace("site_id IS NULL AND ", "") })).toEqual([`${owned!.file}:1`]);
  });

  it("lets nothing but ownedEvent and eventHost build their types", () => {
    const plainEvent: Pick<OwnedEvent, Extract<keyof OwnedEvent, string>> = {
      id: 1,
      host_email: "host@example.com",
      name: "Party",
      event_date: "2026-06-01",
      photos_so_far: 0,
      end_date: null,
      share_token: "a".repeat(32),
      expires_at: 0,
      site_id: null,
      site_origin: null,
      extended: 0,
      kit_line: null,
      faces_enabled: 0,
      face_key_id: null,
      protected: 0,
      cover_photo_id: null,
      welcome_note: null,
      welcome_signature: null,
      checklist_done: "",
      plan: "free",
      studio_until: null,
      approval_required: 0,
  flag_photos: 0,
      just_me: 0,
      likes_enabled: 1,
      comments_enabled: 1,
      invite_only: 0,
      reveal_mode: "now",
      reveal_at: null,
      booking_name: null,
      booking_shown: 0,
      signed_in_email: "host@example.com",
      site_theme: null,
      brand: null,
    };
    // @ts-expect-error A plain object is not an OwnedEvent.
    const forgedEvent: OwnedEvent = plainEvent;

    const plainHost: Pick<EventHost, Extract<keyof EventHost, string>> = { role: "host", eventId: 1 };
    // @ts-expect-error A plain object is not an EventHost.
    const forgedHost: EventHost = plainHost;

    expect([forgedEvent.id, forgedHost.eventId]).toEqual([1, 1]);
  });
});
