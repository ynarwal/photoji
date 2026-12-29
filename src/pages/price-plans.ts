import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../core/kept-days";
import { formatCount } from "../core/html";
import { eventPrice, FREE_PHOTOS, PAID_PHOTOS, REFUND_DAYS, type Currency } from "../features/plans";

export function pricePlans(currency: Currency, createHref: string): string {
  return `<div class="plan"><p class="plan-price">Free</p><p>Up to ${FREE_PHOTOS} photos, kept for ${FREE_KEPT_DAYS} days after the event. Selfie search and your brand included.</p><a class="cta" href="${createHref}">Start free</a></div>
<div class="plan"><p class="plan-price">${eventPrice(currency)}</p><p>Up to ${formatCount(PAID_PHOTOS)} photos, kept for ${PAID_KEPT_DAYS} days after the event, with every feature. Full refund within ${REFUND_DAYS} days.</p><a class="cta yellow" href="${createHref}">Create an event</a></div>`;
}
