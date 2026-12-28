import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../core/kept-days";
import { formatCount } from "../core/html";
import { eventPrice, FREE_PHOTOS, PAID_PHOTOS, type Currency } from "../features/plans";

export function pricePlans(currency: Currency): string {
  return `<ul class="price-plans">
<li><p class="plan-price">Free</p><p class="plan-room">Up to ${FREE_PHOTOS} photos</p><p>Kept for ${FREE_KEPT_DAYS} days after the event. Finding your photos with a selfie is included.</p></li>
<li class="paid-plan"><p class="plan-price">${eventPrice(currency)} <span>once</span></p><p class="plan-room">Up to ${formatCount(PAID_PHOTOS)} photos</p><p>Kept for ${PAID_KEPT_DAYS} days after the event, with every feature.</p></li>
</ul>`;
}
