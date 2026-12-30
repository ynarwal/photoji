import type { Hono } from "hono";
import type { Child } from "hono/jsx";
import type { EarlyStart, SeenEvent } from "./early-reads";
import type { OpenEvent, OwnedEvent } from "./queries";
import type { Setting } from "./setting";

// What a feature adds to the host event page. The page places each part in FEATURES order.
export type HostEventPageParts = {
  css?: string;
  cardAfterHeader?: (event: OwnedEvent, url: URL, country: string | undefined, spots: HostEventPageSpots[]) => Child;
  cardAfterShare?: (event: OwnedEvent, photos: number) => Child;
  cardAfterChecklist?: (event: OwnedEvent, url: URL, country: string | undefined, spots: HostEventPageSpots[]) => Child;
  guestPageNote?: (event: OwnedEvent) => Child;
  guestPageLink?: (event: OwnedEvent) => Child;
  settingAfterJoin?: (event: OwnedEvent) => Setting | null;
  sheetAfterJoin?: (event: OwnedEvent) => Child;
  settingBeforeJustMe?: (event: OwnedEvent) => Setting | null;
  sheetBeforeJustMe?: (event: OwnedEvent) => Child;
  sheet?: (event: OwnedEvent, url: URL, country: string | undefined, spots: HostEventPageSpots[]) => Child;
  load?: (env: Env, event: OwnedEvent) => { statement: D1PreparedStatement; render: (result: D1Result) => HostEventPageSpots } | null;
};

export type HostEventPageSpots = {
  cardAfterHeader?: Child;
  cardAfterShare?: Child;
  sheetAtEnd?: Child;
  joinSheetSection?: Child;
  plan?: PlanUse;
};

export type RefundTerms = { daysLeft: number; expiresAt: number; goesBackTo: "free" | "studio" };
export type WayUp = "event" | "plan" | "prepaid";
export type PlanUse = { photos: number; prepaidLeft: number; refund: RefundTerms | null; wayUp: WayUp | null };

export type EventPageViewer = { event: SeenEvent; isHost: boolean; guestId: string; seesEveryone: boolean; revealed: boolean; hasName: boolean };

export type EventPageSpots = {
  firstTab?: { tab: Child; isOpen: boolean };
  tabAfterMine?: Child;
  section?: Child;
  // The photographer's own line, above the event's name.
  masthead?: Child;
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

export function wayUpIn(spots: HostEventPageSpots[]): WayUp | null {
  return spots.find((spot) => spot.plan)?.plan?.wayUp ?? null;
}

// src/index.ts puts every feature's page parts on c.var, since only it may read the registry.
export type AppEnv = {
  Bindings: Env;
  Variables: { hostEventPageParts: HostEventPageParts[]; eventPageParts: EventPageParts[]; isInviteForm?: boolean };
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
  scheduled?: (env: Env) => Promise<void>;
  everyFiveMinutes?: (env: Env) => Promise<void>;
};
