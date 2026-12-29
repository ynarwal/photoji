import { DAY_MS, EVENT_SITE_ORIGIN, EVENT_SITE_THEME } from "../../core/event";
import { withSiteTheme } from "../../core/event-look";
import type { SiteTheme } from "../../core/theme";
import type { BookingChoice } from "./booking";
import { contactText, type Contact, type Lead, type NewLead } from "./lead";

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
export const LEADS_PER_ADDRESS_PER_HOUR = 10;
export const LEADS_PER_EVENT_PER_DAY = 50;
export const LEADS_LISTED = 100;
const RETRY_AFTER_MS = 2 * MINUTE_MS;
const RETRY_FOR_MS = DAY_MS;
const RETRIES_PER_RUN = 20;

export type LeadToEmail = NewLead & { id: number; eventId: number; eventName: string; site_id: number | null; site_origin: string | null; site_theme: SiteTheme | null };

export async function saveBooking(env: Env, eventId: number, choice: BookingChoice): Promise<void> {
  const update =
    choice.kind === "show"
      ? env.DB.prepare("UPDATE events SET booking_name = ?, booking_shown = 1 WHERE id = ?").bind(choice.name, eventId)
      : env.DB.prepare("UPDATE events SET booking_shown = 0 WHERE id = ?").bind(eventId);
  await update.run();
}

export function bookingNameStatement(env: Env, eventId: number): D1PreparedStatement {
  return env.DB.prepare("SELECT booking_name FROM events WHERE id = ? AND booking_shown = 1").bind(eventId);
}

export function bookingName(result: D1Result): string | null {
  const row = result.results[0];
  const isRow = typeof row === "object" && row !== null && "booking_name" in row;
  return isRow && typeof row.booking_name === "string" ? row.booking_name : null;
}

export async function takesLeads(env: Env, eventId: number): Promise<boolean> {
  return bookingName(await bookingNameStatement(env, eventId).all()) !== null;
}

export async function claimLead(env: Env, eventId: number, ip: string, now: number): Promise<boolean> {
  const claimed = await env.DB.prepare(
    `INSERT INTO lead_attempts (event_id, ip, attempted_at) SELECT ?1, ?2, ?3
      WHERE (SELECT COUNT(*) FROM lead_attempts WHERE event_id = ?1 AND ip = ?2 AND attempted_at > ?4) < ?5
        AND (SELECT COUNT(*) FROM lead_attempts WHERE event_id = ?1 AND attempted_at > ?6) < ?7
      RETURNING attempted_at`,
  )
    .bind(eventId, ip, now, now - HOUR_MS, LEADS_PER_ADDRESS_PER_HOUR, now - DAY_MS, LEADS_PER_EVENT_PER_DAY)
    .first();
  return claimed !== null;
}

export async function deleteOldAttempts(env: Env, now = Date.now()): Promise<void> {
  await env.DB.prepare("DELETE FROM lead_attempts WHERE attempted_at <= ?").bind(now - DAY_MS).run();
}

export async function saveLead(env: Env, eventId: number, { name, contact, message }: NewLead, now: number): Promise<number> {
  const id = await env.DB.prepare("INSERT INTO leads (event_id, name, contact_kind, contact, message, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
    .bind(eventId, name, contact.kind, contactText(contact), message, now)
    .first("id");
  if (typeof id !== "number") throw new Error("A booking request was saved without an id");
  return id;
}

type StoredLead = NewLead & { id: number };

function parseContactColumns(kind: unknown, contact: unknown): Contact {
  if (kind === "email" && typeof contact === "string") return { kind, address: contact };
  if (kind === "phone" && typeof contact === "string") return { kind, number: contact };
  throw new Error("A booking request has a contact of the wrong type");
}

function parseStoredLead({ id, name, contact_kind, contact, message }: Record<string, unknown>): StoredLead {
  const hasMessage = message === null || typeof message === "string";
  if (typeof id !== "number" || typeof name !== "string" || !hasMessage) throw new Error("A booking request has a column of the wrong type");
  return { id, name, contact: parseContactColumns(contact_kind, contact), message };
}

function parseListedLead(row: unknown): Lead {
  const columns: Record<string, unknown> = { ...(typeof row === "object" ? row : null) };
  const { created_at, emailed_at } = columns;
  if (typeof created_at !== "number") throw new Error("A booking request has no time");
  return { ...parseStoredLead(columns), createdAt: created_at, isEmailed: emailed_at !== null };
}

export function leadsStatement(env: Env, eventId: number): D1PreparedStatement {
  return env.DB.prepare("SELECT id, name, contact_kind, contact, message, created_at, emailed_at FROM leads WHERE event_id = ? ORDER BY id DESC LIMIT ?").bind(eventId, LEADS_LISTED);
}

export function leadsFrom(result: D1Result): Lead[] {
  return result.results.map(parseListedLead);
}

export async function deleteLead(env: Env, eventId: number, leadId: number): Promise<boolean> {
  const { meta } = await env.DB.prepare("DELETE FROM leads WHERE id = ? AND event_id = ?").bind(leadId, eventId).run();
  return meta.changes > 0;
}

function parseLeadToEmail(row: Record<string, unknown>): LeadToEmail {
  const { event_id, event_name, site_id, site_origin, site_theme } = row;
  const hasSiteTypes = (site_id === null || typeof site_id === "number") && (site_origin === null || typeof site_origin === "string") && (site_theme === null || typeof site_theme === "string");
  if (typeof event_id !== "number" || typeof event_name !== "string" || !hasSiteTypes) throw new Error("A booking request's event has a column of the wrong type");
  return { ...parseStoredLead(row), eventId: event_id, eventName: event_name, ...withSiteTheme({ site_id, site_origin, site_theme }) };
}

export async function findUnsentLead(env: Env, leadId: number): Promise<LeadToEmail | null> {
  const row = await env.DB.prepare(
    `SELECT leads.id, event_id, leads.name, contact_kind, contact, message, events.name AS event_name, site_id, ${EVENT_SITE_ORIGIN}, ${EVENT_SITE_THEME}
      FROM leads JOIN events ON events.id = leads.event_id WHERE leads.id = ? AND emailed_at IS NULL`,
  )
    .bind(leadId)
    .first();
  return row ? parseLeadToEmail(row) : null;
}

export async function findLeadsToRetry(env: Env, now: number): Promise<number[]> {
  const { results } = await env.DB.prepare("SELECT id FROM leads WHERE emailed_at IS NULL AND created_at <= ? AND created_at > ? ORDER BY id LIMIT ?")
    .bind(now - RETRY_AFTER_MS, now - RETRY_FOR_MS, RETRIES_PER_RUN)
    .all();
  return results.flatMap(({ id }) => (typeof id === "number" ? [id] : []));
}

export async function markEmailed(env: Env, leadId: number, now: number): Promise<void> {
  await env.DB.prepare("UPDATE leads SET emailed_at = ? WHERE id = ?").bind(now, leadId).run();
}
