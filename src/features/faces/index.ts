import type { Feature } from "../../core/feature";
import { asksForName, routes } from "./routes";
import { guestFaces, guestFacesStatement } from "./queries";
import { EventLinks, MissingKeyNote } from "../../core/face-key-parts";
import { FACES_CSS, FACES_TAB_CSS, FacesAfterName, FacesSection, FacesSheet, FacesTab, ForgetFaces, OptinSwitch, PrepareFaces, facesSetting } from "./views";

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
    load: (env, { event, isHost, guestId, hasName }) => ({
      statement: guestFacesStatement(env, event.id, guestId),
      render: (result) => {
        const { enabled, opted, keyId } = guestFaces(result);
        const [eventId, token] = [event.id, event.share_token];
        const links = EventLinks({ event: { id: eventId, share_token: token, face_key_id: keyId }, makesKey: isHost && enabled });
        if (!enabled) return { section: [ForgetFaces({ eventId }), links] };
        const hostStrip = isHost ? { strip: [PrepareFaces({ eventId, token }), MissingKeyNote({ className: "missing-key" })] } : {};
        const always = { ...hostStrip, settingInYourName: OptinSwitch({ token, opted }) };
        const mustGiveName = asksForName(event) && !hasName;
        if (mustGiveName) return { ...always, section: [links, ForgetFaces({ eventId }), FacesAfterName({ token })] };
        return { ...always, tabAfterMine: FacesTab(), section: [links, FacesSection({ token, eventId, opted })] };
      },
    }),
  },
};
