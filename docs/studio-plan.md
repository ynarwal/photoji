# The Studio plan

A photographer who shoots often can pay monthly instead of once per event: $19, £15, €17 or A$29 a month. While the plan runs, every personal event they make is a studio event, with every paid feature and room for 5,000 photos. The free events they already had move to the plan. Events paid for on their own, events from before pricing and company events stay as they are.

The plan is built but not on sale. `/host/studio` and everything under it answer 404 until the `FEATURE_FLAG_STUDIO` flag is on. Stripe's messages about a subscription that already exists are handled whether the flag is on or off.

## Turning it on

Try all of this in a Stripe sandbox first.

1. Give the restricted Stripe key write access to Checkout Sessions, Subscriptions, Charges and refunds, and the customer portal, and read access to Invoices.

2. Add these events to the webhook endpoint, beside the four in the README:

   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.paid`
   - `invoice.payment_failed`

3. In Stripe's customer portal settings, let customers cancel at the end of the billing period with no proration, update their payment method and see their invoices. Leave switching plans, changing quantities and pausing off.

4. In Stripe's billing settings for failed payments, retry for two weeks, then leave the subscription overdue. The site cancels it itself after 14 days.

5. Turn the flag on:

   ```
   printf on | npx wrangler secret put FEATURE_FLAG_STUDIO
   ```

Once somebody has subscribed, don't turn the flag off: the page where they cancel or ask for a refund would answer 404 too.

## How the plan's state is decided

Stripe's messages can come twice, late or in the wrong order, so the site never acts on what one says. A message only says which subscription to look at. The site then reads that subscription from Stripe and works out the state from the answer (`src/features/plans/studio/state.ts`).

Two messages can be handled at the same moment. Each studio row has a version number: a change is saved only if the version is still the one read before asking Stripe, and otherwise the site reads both again. If Stripe can't be reached, the webhook answers 500 and Stripe sends the message again for three days.

```mermaid
flowchart TD
  M[Stripe message, or the five-minute job] --> R[Read the subscription from Stripe]
  R --> D{What is it now?}
  D -->|Month paid| A[active, until the month ends and 14 days more]
  D -->|Cancelled for the end of the month| E[ending, until the month ends]
  D -->|Payment failed| L[late, 14 days from the end of the paid month]
  D -->|Refunded, or over| X[ended]
  L -->|Paid| A
  L -->|14 days pass| X
```

## When a message never comes

Each studio holds `works_until`, the moment its events stop taking photos. Every upload compares it with the clock, so a missed message can't keep a plan going.

The five-minute job also asks Stripe by itself: about an open payment page every five minutes until it is paid or closes, about a renewal from the moment the paid month is over, and every hour after a failed call. If Stripe still can't be read when `works_until` passes, the site ends the plan by its own date and cancels at Stripe as soon as it answers.

If Stripe says it has no such subscription, as after a move to another Stripe account, a plan that is running keeps running until its own date, so a wrong key can't end every plan. A plan that was already being closed counts as closed, and the host can start again.

A message that is ours but whose host can't be read answers 500 and logs its id and the subscription's id. Stripe shows it as failing and sends it again. A host who paid through our page still gets the plan within five minutes or so, because the job knows who opened that page.

## When the plan ends

Studio events stop taking photos. Guests can still see and download what is there. Each event is deleted 90 days after its last day, or 30 days after the plan ended if that is later. Extra 30 days the host had asked for are dropped, or one paid month could keep events for years. After a refund an event gets 30 days, as when a single event is refunded, and never more than it already had.

The first payment can be refunded once for each email, within 14 days, from the button on `/host/studio`. The plan then ends at once. If the host subscribes again, no later payment can be refunded from the button. You can still refund any payment in Stripe's dashboard: a full refund of the latest month ends the plan, and so does a lost dispute about any month. Refunding an older month changes nothing.
