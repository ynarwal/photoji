import type { Feature } from "../../core/feature";
import { routes } from "./routes";
import { BRAND_LINK_CSS, BrandLink } from "./views";

export const brand: Feature = {
  name: "brand",
  basePath: "/",
  routes,
  css: BRAND_LINK_CSS,
  hostEventPage: {
    guestPageLink: (event) => (event.site_id === null ? BrandLink({ event }) : null),
  },
};
