import type { Feature } from "../../core/feature";
import { routes } from "./routes";
import { HOST_HOME_STYLESHEET_CSS } from "./views";

export { parseNewDates, type EventDates } from "./event-dates";
export { EVENT_NAME_MAX } from "./new-event";

export const hostHome: Feature = {
  name: "host-home",
  basePath: "/host",
  routes,
  css: HOST_HOME_STYLESHEET_CSS,
};
