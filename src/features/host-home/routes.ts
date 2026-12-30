import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { keepOutOfCache } from "../../core/html";
import { sessionEmail, sessionHash } from "../../core/host-session";
import { findHostEvents, type HostEventListing } from "../../core/queries";
import { type Booking, bookingOf } from "../leads";
import { isStudioOn } from "../../core/studio-sale";
import { findPackCredits, findSubscriberStorage, prepaidLine } from "../plans";
import { findMemberSites, insertFreeEvent, insertPrepaidEvent, type MemberSite } from "./queries";
import { parseEventDates } from "./event-dates";
import { activeFreeEvents, isAtFreeLimit, type FreeLimit } from "./free-limit";
import { EVENT_NAME_MAX, PERSONAL, newEventPage, type NewEventField, type NewEventForm } from "./new-event";
import { hostHomePage } from "./views";

export const routes = new Hono<AppEnv>();

routes.get("/", (c) => hostHome(c.req.raw, c.env));
routes.get("/new", (c) => newEventForm(c.req.raw, c.env));
routes.post("/", (c) => createEvent(c.req.raw, c.env));

function toLogin(request: Request): Response {
  return Response.redirect(new URL("/login", request.url).href, 302);
}

type Member = { email: string; sites: MemberSite[] };

async function signedInMember(request: Request, env: Env): Promise<Member | null> {
  const tokenHash = await sessionHash(request);
  if (tokenHash === null) return null;
  const [email, sites] = await Promise.all([sessionEmail(request, env), findMemberSites(env, tokenHash)]);
  return email === null ? null : { email, sites };
}

async function hostHome(request: Request, env: Env): Promise<Response> {
  const tokenHash = await sessionHash(request);
  if (tokenHash === null) return toLogin(request);
  const [host, events, credits, storage] = await Promise.all([signedInMember(request, env), findHostEvents(env, tokenHash), findPackCredits(env, tokenHash), findSubscriberStorage(env, tokenHash)]);
  if (!host) return toLogin(request);
  const { email, sites } = host;
  const isStudioSold = isStudioOn(env);
  const hasStudioLink = isStudioSold || storage !== null;
  const usedBytes = storage?.isRunning ? storage.usedBytes : null;
  const page = await hostHomePage({ email, events, prepaidLeft: prepaidLine(credits.left), sites, isStudioSold, hasStudioLink, usedBytes });
  keepOutOfCache(page);
  return page;
}

async function newEventForm(request: Request, env: Env): Promise<Response> {
  const signInFirst = () => Response.redirect(new URL(`/login?next=${encodeURIComponent("/host/new")}`, request.url).href, 302);
  const tokenHash = await sessionHash(request);
  if (tokenHash === null) return signInFirst();
  const [host, limit] = await Promise.all([signedInMember(request, env), findFreeLimit(env, tokenHash)]);
  if (!host) return signInFirst();
  return newEventPage({ sites: host.sites, limit: isAtFreeLimit(limit.events) ? limit : null });
}

async function findFreeLimit(env: Env, tokenHash: string): Promise<FreeLimit> {
  const [events, credits] = await Promise.all([findHostEvents(env, tokenHash), findPackCredits(env, tokenHash)]);
  return { events: activeFreeEvents(events), prepaidLeft: credits.left, isStudioSold: isStudioOn(env), isRefusal: false };
}

async function notCreated(env: Env, tokenHash: string, isPrepaid: boolean, form: Pick<NewEventForm, "values" | "sites">): Promise<Response> {
  const limit = await findFreeLimit(env, tokenHash);
  if (!isPrepaid) return newEventPage({ ...form, limit: { ...limit, isRefusal: true }, status: 409 });
  const error = "You have no prepaid events left, so this one wasn’t created.";
  return newEventPage({ ...form, error, field: "prepaid", limit: isAtFreeLimit(limit.events) ? limit : null, status: 409 });
}

// A missing choice is a personal event, as for a host in no company. A company the host isn't a member of is refused.
function chosenSite(posted: unknown, sites: MemberSite[]): MemberSite | null | "refused" {
  if (posted === null || posted === PERSONAL) return null;
  return sites.find((site) => String(site.id) === posted) ?? "refused";
}

function lastBooking(events: HostEventListing[], site: MemberSite | null): Booking {
  const last = events.find((event) => event.site_id === (site?.id ?? null));
  return last ? bookingOf(last) : { kind: "hidden", name: null };
}

async function createEvent(request: Request, env: Env): Promise<Response> {
  const tokenHash = await sessionHash(request);
  if (tokenHash === null) return toLogin(request);
  const [host, events] = await Promise.all([signedInMember(request, env), findHostEvents(env, tokenHash)]);
  if (!host) return toLogin(request);
  const { email, sites } = host;
  const form = await request.formData();
  const name = String(form.get("name") ?? "").trim();
  const date = String(form.get("date") ?? "").trim();
  const endDate = String(form.get("end_date") ?? "").trim();
  const site = chosenSite(form.get("site"), sites);
  const guestsCanAdd = form.get("mode") === "everyone";
  const values = { name, date, endDate, site: site === null || site === "refused" ? PERSONAL : String(site.id), guestsCanAdd };
  const refuse = (error: string, field: NewEventField = "name") => newEventPage({ error, values, field, sites, status: 400 });
  if (!name) return refuse("Please enter an event name.");
  if (name.length > EVENT_NAME_MAX) return refuse(`The event name must be ${EVENT_NAME_MAX} characters or fewer.`);
  if (!date) return refuse("Please choose the event date.", "date");
  const dates = parseEventDates(date, endDate);
  if ("error" in dates) return refuse(dates.error, dates.field);
  if (site === "refused") return refuse("You’re not a member of that company, so the event can only be personal.", "site");

  const isPrepaid = form.get("pay") === "prepaid";
  const event = { host: email, name, dates, guestsCanAdd, site, booking: lastBooking(events, site) };
  const id = isPrepaid ? await insertPrepaidEvent(env, event) : await insertFreeEvent(env, event);
  if (id === null) return notCreated(env, tokenHash, isPrepaid, { values, sites });
  const eventPath = `/host/events/${id}`;
  const flash = `event_created=1; Path=${eventPath}; Max-Age=60; Secure; SameSite=Lax`;
  return new Response(null, { status: 303, headers: { location: isPrepaid ? `${eventPath}?checkout=prepaid` : eventPath, "set-cookie": flash } });
}
