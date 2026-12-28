import { Hono } from "hono";
import { eventGate } from "../../core/access";
import { guestId } from "../../core/event";
import type { EarlyStart } from "../../core/early-reads";
import type { AppEnv } from "../../core/feature";
import { eventHost } from "../../core/host-session";
import { renderPage } from "../../core/layout";
import { isRevealed, parseReveal, seesEveryone } from "../../core/reveal";
import { albumNames, albumPhotos } from "./queries";
import { shelfOf } from "./shelf";
import { Shelf } from "./views";

export const routes = new Hono<AppEnv>();

routes.get("/albums", eventGate(), async (c) => {
  const event = c.var.event;
  const [everyone, host] = await Promise.all([seesEveryone(c.req.raw, c.env, event), eventHost(c.req.raw, c.env, event)]);
  const viewer = { guestId: guestId(c.req.raw, event.share_token), seesEveryone: everyone };
  const [names, photos] = await Promise.all([albumNames.load(c.env, event.id), albumPhotos.load(c.env, event.id, viewer, event.likes_enabled === 1)]);
  return renderPage(Shelf({ token: event.share_token, shelf: shelfOf(names, photos), isHost: host !== null }));
});

export const earlyStarts: EarlyStart[] = [
  {
    path: "/albums",
    start: (request, env, event) => {
      albumNames.start(env, event.id);
      albumPhotos.start(env, event.id, { guestId: guestId(request, event.share_token), seesEveryone: isRevealed(parseReveal(event)) }, event.likes_enabled === 1);
    },
  },
];
