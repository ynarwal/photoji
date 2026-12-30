import type { EventRow } from "./event";

export const STUDIO_PATH = "/host/studio";

export function isStudioOn(env: Env): boolean {
  return env.FEATURE_FLAG_STUDIO === "on";
}

export type OnSale = "event" | "plan" | "nothing";

// What a host can buy so that this event holds more. The plan covers no company's events.
export function onSaleFor({ site_id }: Pick<EventRow, "site_id">, isStudioSold: boolean): OnSale {
  if (!isStudioSold) return "event";
  return site_id === null ? "plan" : "nothing";
}
