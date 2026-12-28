import type { Currency } from "../features/plans";
import { PRICING_ALL_LINK, PRICING_TEXT, PRICING_TITLE } from "./landing-copy";
import { demoHeading } from "./landing-demo";
import { pricePlans } from "./price-plans";

export function packsHref(isHost: boolean): string {
  return isHost ? "/host/packs" : "/login?next=/host/packs";
}

export function pricingSection(currency: Currency): string {
  return `<section class="pricing" aria-labelledby="pricing-title">
${demoHeading({ name: "pricing", title: PRICING_TITLE, lede: PRICING_TEXT })}
${pricePlans(currency)}
<a class="price-all" href="/pricing">${PRICING_ALL_LINK}</a>
</section>`;
}
