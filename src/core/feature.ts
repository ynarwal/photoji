import type { Hono } from "hono";
import type { Child } from "hono/jsx";
import type { EarlyStart, SeenEvent } from "./early-reads";
import type { Plan } from "./event";
import type { OpenEvent, OwnedEvent } from "./queries";
import type { Setting } from "./setting";

// What a feature adds to the host event page. The page places each part in FEATURES order.
export type HostEventPageParts = {
  css?: string;
  guestCountInHeader?: (event: OwnedEvent, counted: number, plainCount: string) => string;
  cardAfterHeader?: (event: OwnedEvent, url: URL, country: string | undefined, counted: number, spots?: HostEventPageSpots[]) => Child;
  cardAfterChecklist?: (event: OwnedEvent, url: URL, country: string | undefined, counted: number, spots?: HostEventPageSpots[]) => Child;
  guestPageNote?: (event: OwnedEvent) => Child;
  settingAfterJoin?: (event: OwnedEvent) => Setting | null;
  sheetAfterJoin?: (event: OwnedEvent) => Child;
  settingBeforeJustMe?: (event: OwnedEvent) => Setting | null;
  sheetBeforeJustMe?: (event: OwnedEvent) => Child;
  sheet?: (event: OwnedEvent, url: URL, country: string | undefined, spots?: HostEventPageSpots[]) => Child;
  load?: (env: Env, event: OwnedEvent) => { statement: D1PreparedStatement; render: (result: D1Result) => HostEventPageSpots } | null;
};

export type HostEventPageSpots = {
  cardAfterHeader?: Child;
  cardAfterShare?: Child;
  sheetAtEnd?: Child;
  joinSheetSection?: Child;
  prepaidEvents?: PrepaidEvents[];
};

// The host's unused events of one size, bought in packs, that would upgrade this event.
export type PrepaidEvents = { plan: Plan; guests: number; packs: number };

export type EventPageViewer = { event: SeenEvent; isHost: boolean; guestId: string; seesEveryone: boolean; revealed: boolean; hasName: boolean };

export type EventPageSpots = {
  firstTab?: { tab: Child; isOpen: boolean };
  tabAfterMine?: Child;
  section?: Child;
  strip?: Child;
  settingInYourName?: Child;
};

export type EventPageParts = {
  cssAfterStylesheet?: string;
  tabAfterMine?: (event: OpenEvent) => Child;
  section?: (event: OpenEvent) => Child;
  settingInYourName?: (event: OpenEvent, isHost: boolean) => Child;
  sheetAfterYourName?: (event: OpenEvent) => Child;
  load?: (env: Env, viewer: EventPageViewer) => { statement: D1PreparedStatement; render: (result: D1Result) => EventPageSpots } | null;
};

export type Announcements = {
  guestContributed: { eventId: number };
};

export type Emit = <Name extends keyof Announcements>(name: Name, payload: Announcements[Name]) => void;

export type Reactions = { [Name in keyof Announcements]?: (env: Env, payload: Announcements[Name]) => Promise<void> };

// src/index.ts puts every feature's page parts on c.var, and an emit that runs their reactions, since only it may read the registry.
export type AppEnv = {
  Bindings: Env;
  Variables: { hostEventPageParts: HostEventPageParts[]; eventPageParts: EventPageParts[]; emit: Emit; isInviteForm?: boolean };
};

// What eventGate puts on c.var: the event for the handlers after it, or whether its refusal is the invite email form.
export type EventEnv = { Bindings: Env; Variables: { event: OpenEvent; isInviteForm?: boolean } };

// Only share tokens reach event features, so other /e/ paths like the sample event at /e/demo stay with their own routes.
export const EVENT_BASE_PATH = "/e/:token{[0-9a-f]{32}}";

// What ownedEventGate puts on c.var for the handlers after it.
export type HostEnv = { Bindings: Env; Variables: { event: OwnedEvent } };

// One host event's routes: the page and everything a host does to that event.
export const HOST_EVENT_BASE_PATH = "/host/events/:id{[0-9]+}";

// A feature with no routes of its own leaves out both basePath and routes.
type FeatureRoutes = { basePath: string; routes: Hono<AppEnv> } | { basePath?: undefined; routes?: undefined };

export type Feature = FeatureRoutes & {
  name: string;
  earlyStarts?: EarlyStart[];
  // Rules for the site's one stylesheet. They follow the shared rules, in FEATURES order.
  css?: string;
  hostEventPage?: HostEventPageParts;
  eventPage?: EventPageParts;
  on?: Reactions;
  scheduled?: (env: Env) => Promise<void>;
  everyFiveMinutes?: (env: Env) => Promise<void>;
};
