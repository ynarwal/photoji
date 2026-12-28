# Local currencies

Visitors in the UK, the eurozone and Australia see prices in pounds, euros and Australian dollars, and Stripe Checkout charges them in that currency. Everyone else sees and pays US dollars.

`PRODUCT.md` lists the prices under Pricing. This doc says how it is built. Languages come after this and are not covered here.

## The idea in short

A paid event has one price per currency in `src/features/plans/prices.ts`, written out by hand rather than converted, so the numbers stay round. A pack's price is worked out from it in the same currency, in `src/features/plans/packs.ts`. The visitor's country, from Cloudflare's `request.cf.country`, picks the currency. That is free, needs no new binding and calls no outside host. The page that shows a price also puts the currency in the form it posts, so Checkout charges exactly what the visitor saw.

```mermaid
flowchart LR
  V[Visitor] -->|cf.country| P[Page picks currency]
  P -->|prices in that currency, currency in the form| F[Upgrade or pack form]
  F --> C[Stripe Checkout in that currency]
  C -->|signed webhook with currency and amount_total| W[Webhook upgrades the event]
  W --> R[(payments row with currency)]
```

The country rule is a pure function, `currencyFor(country)`. `GB` gives `gbp` and `AU` gives `aud`. These give `eur`: the 21 eurozone members (`AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK`, Bulgaria having joined in January 2026) and the places that use the euro without being members (`AD MC SM VA ME XK`). Anything else, including no country at all, gives `usd`.

A currency is a literal type, `"usd" | "gbp" | "eur" | "aud"`, parsed once from the form or from Stripe's webhook. A value outside the four is refused, never treated as US dollars. The webhook doesn't compare the amount with a price: only this site opens its Checkout pages, each at the price of the day, so a price can change while a page is open.

A prepaid event from a pack is a count, not an amount, so it works the same whatever currency bought it. A pack refund goes back through Stripe in the currency it was paid in.

## Things to watch

No page that shows a price is cached in public: the landing page, upgrade sheet and packs page send no public `cache-control`, and nothing in `public/` has a price in it. Keep it that way, because a cached page would show one country's prices to another.

Unit tests set the country with `cf: { country: "GB" }`. Don't count on it under `wrangler dev`, where miniflare looks up the machine's real location and falls back to `US`.

Stripe charges in all four currencies. When a payment's currency differs from the account's payout currency, Stripe converts it and takes a fee. Check the account's payout currency in the dashboard and the fee on Stripe's pricing page.

Not decided: whether the local prices include VAT or GST. Selling to people in the UK, the EU and Australia can bring tax duties, and Stripe's Managed Payments, which would handle them, is turned off. That is the owner's call.

Out of scope for now: letting a visitor pick a different currency by hand, more currencies, and translated pages.
