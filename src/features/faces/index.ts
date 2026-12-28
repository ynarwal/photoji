import type { Feature } from "../../core/feature";
import { asksForName, routes } from "./routes";
import { guestFaces, guestFacesStatement } from "./queries";
import { FACES_CSS, FACES_TAB_CSS, FacesAfterName, FacesSection, FacesSheet, FacesTab, ForgetFaces, OptinSwitch, facesSetting } from "./views";

export const faces: Feature = {
  name: "faces",
  basePath: "/",
  routes,
  css: FACES_CSS + FACES_TAB_CSS,
  hostEventPage: {
    settingBeforeJustMe: (event) => facesSetting(event.faces_enabled === 1),
    sheetBeforeJustMe: (event) => FacesSheet({ eventId: event.id, enabled: event.faces_enabled === 1 }),
  },
  eventPage: {
    load: (env, { event, guestId, hasName }) => ({
      statement: guestFacesStatement(env, event.id, guestId),
      render: (result) => {
        const { enabled, opted } = guestFaces(result);
        const forget = { section: ForgetFaces({ eventId: event.id }) };
        if (!enabled) return forget;
        const optin = { settingInYourName: OptinSwitch({ token: event.share_token, opted }) };
        const mustGiveName = asksForName(event) && !hasName;
        if (mustGiveName) return { ...optin, section: [ForgetFaces({ eventId: event.id }), FacesAfterName({ token: event.share_token })] };
        return { ...optin, tabAfterMine: FacesTab(), section: FacesSection({ token: event.share_token, eventId: event.id, opted }) };
      },
    }),
  },
};
