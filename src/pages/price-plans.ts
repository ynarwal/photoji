import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../core/kept-days";
import { formatCount } from "../core/html";
import { eventPrice, FREE_PHOTOS, PAID_PHOTOS, REFUND_DAYS, studioPrice, type Currency } from "../features/plans";
import { STUDIO_PLAN, STUDIO_START } from "./studio-copy";

function plan(price: string, words: string, button: string): string {
  return `<div class="plan"><p class="plan-price">${price}</p><p>${words}</p>${button}</div>`;
}

export function pricePlans(currency: Currency, createHref: string, studioHref: string | null): string {
  const isStudioSold = studioHref !== null;
  return [
    plan("Free", `Up to ${FREE_PHOTOS} photos, kept for ${FREE_KEPT_DAYS} days after the event. Selfie search and your brand included.`, `<a class="cta" href="${createHref}">Start free</a>`),
    plan(
      isStudioSold ? `${eventPrice(currency)}<small> for one event</small>` : eventPrice(currency),
      `Up to ${formatCount(PAID_PHOTOS)} photos, kept for ${PAID_KEPT_DAYS} days after the event, with every feature. Full refund within ${REFUND_DAYS} days.`,
      `<a class="cta yellow" href="${createHref}">Create an event</a>`,
    ),
    ...(isStudioSold ? [plan(`${studioPrice(currency)}<small> a month</small>`, STUDIO_PLAN, `<a class="cta" href="${studioHref}">${STUDIO_START}</a>`)] : []),
  ].join("\n");
}
