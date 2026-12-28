import { hasPaidFeatures } from "../../core/event";
import { HOST_EVENT_BASE_PATH, type Feature } from "../../core/feature";
import type { OwnedEvent } from "../../core/queries";
import { routes } from "./routes";
import { FlagPhotosSheet, flagPhotosSetting } from "./views";

export { checkPhoto, FLAG_LABELS, isFlag, type Flag } from "./check";
export { emailHostAboutFlag } from "./flag-email";

function canFlagPhotos(event: OwnedEvent): boolean {
  const isOffered = hasPaidFeatures(event.plan) || event.flag_photos === 1;
  return isOffered && event.just_me !== 1;
}

export const aiCheck: Feature = {
  name: "ai-check",
  basePath: HOST_EVENT_BASE_PATH,
  routes,
  hostEventPage: {
    settingBeforeJustMe: (event) => (canFlagPhotos(event) ? flagPhotosSetting(event.flag_photos === 1) : null),
    sheetBeforeJustMe: (event) => (canFlagPhotos(event) ? FlagPhotosSheet({ eventId: event.id, enabled: event.flag_photos === 1 }) : null),
  },
};
