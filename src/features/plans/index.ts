import type { Feature, HostEventPageSpots, PlanUse } from "../../core/feature";
import { isStudioOver } from "../../core/event";
import type { OwnedEvent } from "../../core/host-session";
import { isStudioOn, onSaleFor } from "../../core/studio-sale";
import { retryFailedLimitEmails } from "./limits";
import { routes } from "./routes";
import { planUse, planUseStatement } from "./host-page/queries";
import { checkoutReturn, planComesFirst, wayUp } from "./plan";
import { currencyFor } from "./prices";
import { recountStudioEvents } from "./studio/storage/queries";
import { checkStudios } from "./studio/sync";
import { UpgradeSheet } from "./upgrade-sheet";
import { PlanCard, RefundSheet, UPGRADE_CSS } from "./views";

export { findPackCredits, spendCreditOnEventJustInserted } from "./queries";
export { emailHostNearPhotoLimit, fullEventMessage, isNearPhotoLimit, studioFullMessage, studioOverMessage } from "./limits";
export { canBuy, canUpgrade, FREE_EVENTS, FREE_PHOTOS, PAID_PHOTOS, parsePlan, photoLimit, planName, prepaidLine } from "./plan";
export { currencyFor, eventPrice, REFUND_DAYS, REFUND_NOTICE_DAYS, studioMonth, studioPrice, type Currency } from "./prices";
export { PackPicker } from "./pack-picker";
export { PACK_PICKER_CSS } from "./pack-picker-styles";
export { PACK_RANGE, START_COUNT } from "./packs";
export { UPGRADE_CSS } from "./views";
export { hasSubscription } from "./studio/queries";
export { GRACE_DAYS } from "./studio/state";
export { StorageBar, STORAGE_CSS } from "./studio/storage/bar";
export { findSubscriberStorage } from "./studio/storage/queries";

function planUseIn(spots: HostEventPageSpots[]): PlanUse | undefined {
  return spots.find((spot) => spot.plan)?.plan;
}

function planCard(place: "first" | "later", event: OwnedEvent, url: URL, country: string | undefined, spots: HostEventPageSpots[]) {
  const use = planUseIn(spots);
  if (!use) return null;
  const isOver = isStudioOver(event);
  const checkout = checkoutReturn(event.plan, url.searchParams, event.plan === "studio" && !isOver);
  const belongsFirst = isOver || planComesFirst(event.plan, use.photos, checkout);
  return belongsFirst === (place === "first") ? PlanCard({ event, currency: currencyFor(country), checkout, use }) : null;
}

export const plans: Feature = {
  name: "plans",
  basePath: "/",
  routes,
  hostEventPage: {
    css: UPGRADE_CSS,
    cardAfterHeader: (event, url, country, spots) => planCard("first", event, url, country, spots),
    cardAfterChecklist: (event, url, country, spots) => planCard("later", event, url, country, spots),
    // The limit email and the upload page link to /host/events/:id/upgrade, which shows the page with this sheet open.
    sheet: (event, url, country, spots) => {
      const use = planUseIn(spots);
      return use ? UpgradeSheet({ event, currency: currencyFor(country), openOnLoad: url.pathname.endsWith("/upgrade"), use }) : null;
    },
    load: (env, event) => ({
      statement: planUseStatement(env, event.id, event.signed_in_email),
      render: (result) => {
        const used = planUse(result);
        const onSale = onSaleFor(event, isStudioOn(env));
        const plan = { ...used, wayUp: wayUp(event, onSale, used.prepaidLeft) };
        return { plan, ...(used.refund === null ? {} : { sheetAtEnd: RefundSheet({ event, terms: used.refund, onSale }) }) };
      },
    }),
  },
  scheduled: (env) => recountStudioEvents(env),
  everyFiveMinutes: async (env) => {
    await checkStudios(env);
    await retryFailedLimitEmails(env);
  },
};
