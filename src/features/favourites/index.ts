import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import { routes } from "./routes";
import { FAVOURITES_CARD_CSS, FavouritesCard } from "./views";

export const favourites: Feature = {
  name: "favourites",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  hostEventPage: {
    css: FAVOURITES_CARD_CSS,
    cardAfterShare: (event, photos) => (photos === 0 ? null : FavouritesCard({ event })),
  },
};
