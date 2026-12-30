import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../core/kept-days";
import { formatCount } from "../core/html";
import { eventPrice, FREE_PHOTOS, PAID_PHOTOS, REFUND_DAYS, studioPrice, type Currency } from "../features/plans";
import { STUDIO_PLAN, STUDIO_START } from "./studio-copy";

function plan(price: string, words: string, button: string): string {
  return `<div class="plan"><p class="plan-price">${price}</p><p>${words}</p>${button}</div>`;
}

export function pricePlans(currency: Currency, createHref: string, studioHref: string | null): string {
  const free = plan("Free", `Up to ${FREE_PHOTOS} photos, kept for ${FREE_KEPT_DAYS} days after the event. Selfie search and your brand included.`, `<a class="cta" href="${createHref}">Start free</a>`);
  const paidEvent = `Up to ${formatCount(PAID_PHOTOS)} photos, kept for ${PAID_KEPT_DAYS} days after the event, with every feature. Full refund within ${REFUND_DAYS} days.`;
  const paid =
    studioHref === null
      ? plan(eventPrice(currency), paidEvent, `<a class="cta yellow" href="${createHref}">Create an event</a>`)
      : plan(`${studioPrice(currency)}<small> a month</small>`, STUDIO_PLAN, `<a class="cta yellow" href="${studioHref}">${STUDIO_START}</a>`);
  return [free, paid].join("\n");
}
