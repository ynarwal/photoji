import type { Feature } from "../../core/feature";
import { asksForName, routes, showsOwnPhotosFirst } from "./routes";
import { guestFaces, guestFacesStatement } from "./queries";
import { EventLinks, MissingKeyNote } from "../../core/face-key-parts";
import { FacesAfterName, FacesSection, FacesTab, ForgetFaces, OpenOwnPhotos } from "./found-section";
import { FACES_TAB_CSS } from "./found-styles";
import { FACES_CSS, FacesSheet, OptinSwitch, PrepareFaces, facesSetting } from "./views";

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
    load: (env, { event, isHost, guestId, seesEveryone, hasName }) => ({
      statement: guestFacesStatement(env, event.id, { guestId, seesEveryone }),
      render: (result) => {
        const { enabled, opted, keyId, hasPhotos } = guestFaces(result);
        const [eventId, token] = [event.id, event.share_token];
        const links = EventLinks({ event: { id: eventId, share_token: token, face_key_id: keyId }, makesKey: isHost && enabled });
        if (!enabled) return { section: [ForgetFaces({ eventId }), links] };
        const hostStrip = isHost ? { strip: [PrepareFaces({ eventId, token }), MissingKeyNote({ className: "missing-key" })] } : {};
        const always = { ...hostStrip, settingInYourName: OptinSwitch({ token, opted }) };
        const mustGiveName = asksForName(event) && !hasName;
        if (mustGiveName) return { ...always, section: [links, ForgetFaces({ eventId }), FacesAfterName({ token })] };
        const isFirst = showsOwnPhotosFirst(event, isHost);
        const section = [links, FacesSection({ event, opted, isFirst })];
        if (!isFirst) return { ...always, tabAfterMine: FacesTab({ isOpen: false }), section };
        return { ...always, strip: OpenOwnPhotos({ hasPhotos }), firstTab: { tab: FacesTab({ isOpen: hasPhotos }), isOpen: hasPhotos }, section };
      },
    }),
  },
};
