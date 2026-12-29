# The Studio plan

A photographer who shoots often can pay monthly instead of once per event: $19, £15, €17 or A$29 a month. While the plan runs, every personal event they make is a studio event, with every paid feature and room for 5,000 photos. The free events they already had move to the plan. Events paid for on their own, events from before pricing and company events stay as they are.

The plan is built but not on sale. The `FEATURE_FLAG_STUDIO` flag decides that, and off means "no new sales":

- **Off:** nobody can start a plan, no page mentions it, and event packs are sold as before. `/host/studio` and everything under it answer 404, except for a photographer who has had the plan. They can still see it, manage or cancel it and ask for their refund.
- **On:** the plan is on the home page, `/pricing`, `/organisers`, the terms and the photographer's event list, and packs stop being sold. Packs already bought keep working and stay refundable.

Stripe's messages about a subscription are handled either way.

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

6. On the same day, set `TERMS_UPDATED` and `PRIVACY_UPDATED` in `src/pages/terms.tsx` and `src/pages/privacy.tsx` to that date, because both pages change.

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

## The 200 GB

A studio has room for 200 GB of original photos in its events that haven't expired. The limit is 200,000,000,000 bytes.

Each studio event keeps a running total of its photos' bytes in `events.photo_bytes`. The statement that adds or deletes a photo changes the total in the same transaction, so the check adds up a few event rows instead of every photo. With 50,600 photos in 11 events it reads 11 rows in under a millisecond, where adding up the photos reads 50,621.

A photo is accepted while less than 200 GB is used, so the last one can go over by its own size, 25 MB at most. The check is inside the statement that saves the photo or holds its room, and a photo still on its way counts from the moment it starts. Two uploads can't both take the last space, and sending the same photo again adds nothing.

`events.copy_bytes` counts the thumbnails and screen-sized copies in the same way. Nobody sees it, and real photos never reach it: it is there so that somebody sending tiny originals with huge copies meets a limit too.

Every night the job adds up the photos of each studio event again. If a total is wrong it logs the event's id with both numbers and puts it right. It never deletes anything.

`studios.storage_told` remembers which storage email went out last. An email goes at 80% and another when it is full. Neither goes again until use has dropped 1 GB below that mark and risen past it again.

## When a message never comes

Each studio holds `works_until`, the moment its events stop taking photos. Every upload compares it with the clock, so a missed message can't keep a plan going.

The five-minute job also asks Stripe by itself: about an open payment page every five minutes until it is paid or closes, about a renewal from the moment the paid month is over, and every hour after a failed call. If Stripe still can't be read when `works_until` passes, the site ends the plan by its own date and cancels at Stripe as soon as it answers.

If Stripe says it has no such subscription, as after a move to another Stripe account, a plan that is running keeps running until its own date, so a wrong key can't end every plan. A plan that was already being closed counts as closed, and the host can start again.

A message that is ours but whose host can't be read answers 500 and logs its id and the subscription's id. Stripe shows it as failing and sends it again. A host who paid through our page still gets the plan within five minutes or so, because the job knows who opened that page.

## When the plan ends

Studio events stop taking photos. Guests can still see and download what is there. Each event is deleted 90 days after its last day, or 30 days after the plan ended if that is later. Extra 30 days the host had asked for are dropped, or one paid month could keep events for years. The extend sheet, the plan's page and the email when it ends all say so. After a refund an event gets 30 days, as when a single event is refunded, and never more than it already had.

The first payment can be refunded once for each email, within 14 days, from the button on `/host/studio`. The plan then ends at once. If the host subscribes again, no later payment can be refunded from the button. You can still refund any payment in Stripe's dashboard: a full refund of the latest month ends the plan, and so does a lost dispute about any month. Refunding an older month changes nothing.

## Buying one event after the plan ended

An event left on an ended plan can be bought on its own, with a payment or a prepaid event. It becomes an ordinary paid event: it keeps the later of its date and a paid event's date, takes photos again and can be extended once. If the plan started again before the payment arrived, the payment bought nothing and is refunded.

Refunding that payment puts the event back on the ended plan with the date it had before (`payment_refunds.expires_before`), and never a later one than it has now. There are two exceptions to that date:

- It leaves at least a week to download the photos, unless the event had less than that left while paid.
- If photos were added after paying, the event is deleted no later than 30 days after its last day or the refund, whichever is later, like a refunded free event. Otherwise a refund would give months of hosting for nothing.

The extension stays used, so paying again doesn't give another. If the plan is running again by then, the event joins it and counts towards the 200 GB. While a plan holds more than 200 GB and one photo, its events can't be extended, so buying, refunding and starting again can't hold more than the plan's 200 GB for longer than the usual date.
