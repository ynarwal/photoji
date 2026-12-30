import type { HostEventListing } from "../../core/queries";
import { formatEventDate } from "../../core/html";
import { expiryDate } from "../expiry";
import { STUDIO_PATH } from "../../core/studio-sale";
import { FREE_EVENTS } from "../plans";

type FreeEvent = Pick<HostEventListing, "id" | "name" | "expires_at" | "plan" | "site_id">;
export type FreeLimit = { events: FreeEvent[]; prepaidLeft: number; isStudioSold: boolean; isRefusal: boolean };

export function activeFreeEvents(events: FreeEvent[], now = Date.now()): FreeEvent[] {
  return events.filter((event) => event.plan === "free" && event.site_id === null && event.expires_at > now).sort((a, b) => a.expires_at - b.expires_at);
}

export function isAtFreeLimit(events: FreeEvent[]): boolean {
  return activeFreeEvents(events).length >= FREE_EVENTS;
}

export const FREE_LIMIT_CSS = `
.free-limit h2 { margin: 0 0 var(--space-sm); color: var(--fg); font: 600 19px/1.25 var(--font); text-wrap: balance; }
.free-limit p { margin: 0 0 var(--space-sm); color: var(--muted); font: 400 15px/1.5 var(--font); text-wrap: pretty; }
.free-limit ul { margin: var(--space-md) 0 0; padding: 0; list-style: none; }
.free-limit li { display: flex; align-items: center; gap: var(--space-md); min-height: 56px; padding: var(--space-sm) 0; border-top: 1px solid var(--hairline); }
.free-limit li > span { flex: 1; min-width: 0; color: var(--fg); font: 600 15px/1.35 var(--font); overflow-wrap: anywhere; }
.free-limit small { display: block; color: var(--faint); font: 400 13px/1.45 var(--font); }
.free-limit a { display: flex; align-items: center; min-height: 44px; color: var(--fg); font: 600 14px/1 var(--font); text-decoration: underline; text-decoration-color: var(--hairline-strong); text-decoration-thickness: 1px; text-underline-offset: 3px; }
`;

function FreeEventRow({ event: { id, name, expires_at }, isStudioSold }: { event: FreeEvent; isStudioSold: boolean }) {
  return (
    <li>
      <span>
        {name}
        <small>Expires {formatEventDate(expiryDate({ expires_at }))}</small>
      </span>
      {isStudioSold ? null : (
        <a href={`/host/events/${id}/upgrade`} target="_blank" rel="noopener" aria-label={`Upgrade ${name}`}>
          Upgrade
        </a>
      )}
      <a href={`/host/events/${id}/settings`} target="_blank" rel="noopener" aria-label={`Delete ${name}, in its settings`}>
        Delete
      </a>
    </li>
  );
}

function limitWords(held: number, isStudioSold: boolean): { title: string; waysOn: string } {
  const rule = `You can have ${FREE_EVENTS} free events at a time.`;
  const toFree = held - FREE_EVENTS + 1;
  if (toFree <= 1) {
    const waysOn = isStudioSold ? "To make another, start the monthly plan, delete one, or wait for one to expire." : "To make another, upgrade one, delete one, or wait for one to expire.";
    return { title: `All ${FREE_EVENTS} of your free events are in use`, waysOn: `${rule} ${waysOn}` };
  }
  const waysOn = isStudioSold
    ? `You keep the ones you have. To make another, start the monthly plan, delete ${toFree} of them, or wait for ${toFree} to expire.`
    : `You keep the ones you have. To make another, upgrade or delete ${toFree} of them, or wait for ${toFree} to expire.`;
  return { title: `You have ${held} free events`, waysOn: `${rule} ${waysOn}` };
}

export function FreeLimitCard({ limit: { events, prepaidLeft, isStudioSold, isRefusal }, isInCompany }: { limit: FreeLimit; isInCompany: boolean }) {
  const { title, waysOn } = limitWords(events.length, isStudioSold);
  return (
    <div class="card free-limit" role={isRefusal ? "alert" : undefined}>
      <h2>{title}</h2>
      <p>{waysOn} Each link opens in a new tab, so what you typed stays here.</p>
      {isInCompany ? <p>Your company’s events don’t count, and you can create as many as you need.</p> : null}
      {prepaidLeft > 0 ? <p>You have {prepaidLeft === 1 ? "1 prepaid event" : `${prepaidLeft} prepaid events`} left, so you can also create this one as a paid event.</p> : null}
      {isStudioSold ? (
        <a href={STUDIO_PATH} target="_blank" rel="noopener">
          See the monthly plan
        </a>
      ) : null}
      <ul>
        {events.map((event) => (
          <FreeEventRow event={event} isStudioSold={isStudioSold} />
        ))}
      </ul>
    </div>
  );
}
