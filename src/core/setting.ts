import type { Child } from "hono/jsx";
import type { SafeHtml } from "./safe-html";

export const MORE_OPTIONS = "More options";

export type SettingSwitch = { path: string; field: string; title: string; hint: string; isOn: boolean };

// `covers` finds the part to tap, and `outlines` the pieces of it to outline when that isn't all of it.
export type OnPart = { in: "part"; covers: string; outlines?: string; label: string };

export type EditPlace =
  | OnPart
  | { in: "gap"; title: string; hint: string }
  | { in: "more"; group: "join" | "guests" | "event"; switches?: SettingSwitch[] }
  | { in: "host-page" };

export type Setting = {
  sheet: string;
  icon: SafeHtml;
  title: string;
  hint: string;
  value: Child;
  // An extra that is on, which the event's first page then lists. Never true for one that new events start with.
  isExtraOn: boolean;
  id?: string;
  isPaidOnly?: boolean;
  isDestructive?: boolean;
  isHidden?: boolean;
  edit: EditPlace;
};
