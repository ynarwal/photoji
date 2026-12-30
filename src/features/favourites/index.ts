import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { anyFavouriteStatement } from "./queries";
import { routes } from "./routes";
import { FAVOURITES_CARD_CSS, FavouritesCard } from "./views";

export const favourites: Feature = {
  name: "favourites",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  hostEventPage: {
    css: FAVOURITES_CARD_CSS,
    load: (env, event) => ({
      statement: anyFavouriteStatement(env, event.id),
      render: ({ results }) => (results.length === 0 ? {} : { cardAfterShare: FavouritesCard({ event }) }),
    }),
  },
};
