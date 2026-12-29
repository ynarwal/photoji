import { FALLBACK_LIFETIME_MS, keptUntilSql, newShareToken } from "../../core/event";
import type { SitesRow } from "../../core/db-rows.generated";
import type { Booking } from "../leads";
import { FREE_EVENTS, spendCreditOnEventJustInserted } from "../plans";
import type { EventDates } from "./event-dates";

export type MemberSite = Pick<SitesRow, "id" | "name">;

function parseMemberSite(row: Record<string, unknown>): MemberSite[] {
  const { id, name } = row;
  return typeof id === "number" && typeof name === "string" ? [{ id, name }] : [];
}

export async function findMemberSites(env: Env, tokenHash: string): Promise<MemberSite[]> {
  const sites = await env.DB.prepare("SELECT sites.id, sites.name FROM site_members JOIN sites ON sites.id = site_members.site_id WHERE site_members.email = (SELECT email FROM sessions WHERE token_hash = ? AND expires_at > ?) ORDER BY sites.id")
    .bind(tokenHash, Date.now())
    .all();
  return sites.results.flatMap(parseMemberSite);
}

export type NewEvent = { host: string; name: string; dates: EventDates; guestsCanAdd: boolean; site: MemberSite | null; booking: Booking };

function insertStatement(env: Env, plan: "free" | "paid", { host, name, dates, guestsCanAdd, site, booking }: NewEvent): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO events (host_email, name, event_date, share_token, created_at, expires_at, just_me, faces_enabled, plan, site_id, end_date, booking_name, booking_shown, studio_id, photo_bytes, copy_bytes)
      SELECT host, ?2, event_date, ?4, created_at, ${keptUntilSql("plan")}, ?6, 1, plan, site, end_date, ?9, ?10, CASE WHEN plan = 'studio' THEN studio END, CASE WHEN plan = 'studio' THEN 0 END, CASE WHEN plan = 'studio' THEN 0 END
        FROM (SELECT *, CASE WHEN asked_plan = 'free' AND site IS NULL AND studio IS NOT NULL THEN 'studio' ELSE asked_plan END AS plan
          FROM (SELECT ?1 AS host, ?3 AS event_date, ?8 AS end_date, ?5 AS created_at, ?11 AS asked_plan, ?7 AS site, 0 AS expires_at, NULL AS counted_last_day,
            (SELECT id FROM studios WHERE email = ?1 AND works_until > ?5) AS studio)) AS new_event
        WHERE CASE WHEN plan = 'paid' THEN EXISTS (SELECT 1 FROM pack_credits WHERE buyer_email = new_event.host AND used_at IS NULL)
          WHEN plan = 'studio' THEN 1
          ELSE site IS NOT NULL OR (SELECT COUNT(*) FROM events AS held WHERE held.host_email = new_event.host AND held.site_id IS NULL AND held.plan = 'free'
            AND COALESCE(held.expires_at, held.created_at + ?12) > new_event.created_at) < ?13 END
        RETURNING id`,
  ).bind(host, name, dates.date, newShareToken(), Date.now(), guestsCanAdd ? 0 : 1, site?.id ?? null, dates.endDate, booking.name, booking.kind === "shown" ? 1 : 0, plan, FALLBACK_LIFETIME_MS, FREE_EVENTS);
}

function createdId(inserted: D1Result | undefined): number | null {
  const { id } = Object(inserted?.results[0]);
  return typeof id === "number" ? id : null;
}

export async function insertFreeEvent(env: Env, event: NewEvent): Promise<number | null> {
  return createdId(await insertStatement(env, "free", event).run());
}

export async function insertPrepaidEvent(env: Env, event: NewEvent): Promise<number | null> {
  const [inserted] = await env.DB.batch([insertStatement(env, "paid", event), spendCreditOnEventJustInserted(env, event.host)]);
  return createdId(inserted);
}
