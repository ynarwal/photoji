import type { Feature } from "../core/feature";
import { admin } from "./admin";
import { aiCheck } from "./ai-check";
import { albums } from "./albums";
import { auth } from "./auth";
import { brand } from "./brand";
import { demo } from "./demo";
import { eventPage } from "./event-page";
import { expiry } from "./expiry";
import { faces } from "./faces";
import { favourites } from "./favourites";
import { feedback } from "./feedback";
import { hostEventPage } from "./host-event-page";
import { hostHome } from "./host-home";
import { invites } from "./invites";
import { leads } from "./leads";
import { notifications } from "./notifications";
import { photoActions } from "./photo-actions";
import { photoFiles } from "./photo-files";
import { photoReview } from "./photo-review";
import { plans } from "./plans";
import { printKit } from "./print-kit";
import { reveal } from "./reveal";
import { siteTheme } from "./site-theme";
import { slideshow } from "./slideshow";
import { stats } from "./stats";

export const FEATURES: Feature[] = [
  admin,
  aiCheck,
  albums,
  auth,
  brand,
  demo,
  eventPage,
  expiry,
  faces,
  feedback,
  hostEventPage,
  hostHome,
  invites,
  leads,
  // After leads, so a client's favourites follow the booking requests.
  favourites,
  siteTheme,
  notifications,
  photoActions,
  photoFiles,
  photoReview,
  printKit,
  reveal,
  // After every other host event page part, so the upgrade styles still come last.
  plans,
  slideshow,
  stats,
];
