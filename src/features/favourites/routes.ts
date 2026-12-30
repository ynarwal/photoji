import { Hono } from "hono";
import type { AppEnv } from "../../core/feature";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { notFound } from "../../core/html";
import { renderPage } from "../../core/layout";
import { loadFavourites, loadPeople, PEOPLE_LISTED } from "./queries";
import { FAVOURITES_CARD_ID, FavouritesPage, People } from "./views";

export const routes = new Hono<AppEnv>();

routes.get("/favourites", ownedEventGate(), (c) => peopleList(c.req.raw, c.env, c.var.event));
routes.get("/favourites/:person{[0-9a-f-]{13}}", ownedEventGate(), (c) => favouritesPage(c.env, c.var.event, c.req.param("person")));

// Only a piece of a page, so a host who opens the address itself goes to the event.
async function peopleList(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  if (request.headers.get("sec-fetch-dest") === "document") return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}#${FAVOURITES_CARD_ID}` } });
  return renderPage(People({ eventId: event.id, people: await loadPeople(env, event.id), listed: PEOPLE_LISTED }));
}

async function favouritesPage(env: Env, event: OwnedEvent, personKey: string): Promise<Response> {
  const favourites = await loadFavourites(env, event.id, personKey);
  return favourites === null ? notFound() : renderPage(FavouritesPage({ event, favourites }));
}
