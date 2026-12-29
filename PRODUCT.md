# Product

Photo delivery for event photographers. The photographer creates an event, uploads the photos and shares a QR code. A guest scans it, takes one selfie and sees the photos they are in. No app to install, no account for guests.

The photographer is the customer and pays for each event, or by the month for every event they shoot. Guests never pay.

This file says what to build. It wins over every other input. Only the owner changes it; CI fails anyone else's pull request that edits it.

## Principles

- A guest gets from scanning the QR code to seeing their own photos in under 30 seconds.
- The selfie never leaves the guest's phone. Matching runs in the guest's browser, one event at a time. Nothing on our servers can tell who is in a photo.
- The event link is the permission. Anyone with it can view; nobody without it can see anything. The photographer can add a password or make the event invite-only.
- Photos belong to the event's people. Never make them visible outside the event.
- The photographer's name comes first. Galleries carry their brand and a way to book them. Ours stays small.
- A photographer goes from signing in to a printed QR code in two minutes, with nothing to install.
- One price for each event, and one price a month for every event, both shown before sign-up. The monthly plan holds 200 GB and shows how much is used, so nobody has to do sums.
- Each paid event covers its own hosting cost many times over. A new paid service needs a cost against income case first.

## Who uploads

The photographer uploads. That is the default for a new event. The photographer can also let guests add their own photos, which then work as they did before: guests type a name once, upload from their camera roll and see everyone's photos.

## Pricing

One price for each event, by how many photos it holds. Guests are never counted and never pay.

- Free: up to 200 photos, kept for 30 days. A photographer can have 5 free events at a time.
- Paid: $19, £15, €17 or A$29 for each event, up to 5,000 photos, kept for 90 days.

Visitors in the UK see pounds, visitors in the eurozone see euros, visitors in Australia see Australian dollars, and everyone else sees US dollars. Checkout charges the price the visitor saw, in that currency.

The slideshow, approval of guest uploads, the AI check, passwords, invite-only events and the reveal time come with a paid event. Everything else, including finding your photos with a selfie, the photographer's own brand and the button to book them, is on every event.

A free event's page also invites its guests to create an event of their own with us. A paid event's page doesn't.

An event takes photos until it is full, whoever adds them. The photographer is told before an upload that won't fit. The photos that don't fit wait, and carry on by themselves once the photographer pays. Photos an event already has stay until it expires.

A paid event is refunded in full within 14 days if the photographer asks, with a button on the event's page. It goes back to free, takes no new photos until it holds fewer than 200 or is paid for again, and is kept like a free event: 30 days after its last day, or after the refund if that is later, but never longer than the date it already had. The refund itself deletes no photo. The photographer is emailed the new date and how to keep the photos, and gets the free event's warnings before it. Paying again brings back the paid time.

The 5 free events are the ones on this site that haven't expired. Paid events, company events and events from before there were prices don't count. A photographer who has 5 can upgrade one, delete one, wait for one to expire, or create a paid event with one of their prepaid events. Nobody loses an event for having more than 5, for example after a refund.

Photographers who run several events can buy a pack: 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30 or 50 paid events, paid once. Each event costs the usual price less a discount, rounded down to the cent: 30% off from 3 events, 43% off from 5, 45% off from 10 and 50% off from 20. Prepaid events belong to the photographer's sign-in email and never expire. A pack with none of its events used is refunded in full within 14 days. Packs stop being sold once the Studio plan is on sale. The ones already bought keep working, on the same terms.

A photographer who shoots often can take the Studio plan instead: $19, £15, €17 or A$29 a month, with no yearly price. While it runs, every personal event they make has every paid feature, room for 5,000 photos and 90 days, and they can keep an event 30 days longer as often as they like. The free events they already have move to the plan. Company events aren't covered, and the plan belongs to one sign-in email.

The plan holds 200 GB, counting only the original photos in its events that haven't expired. The photographer sees how much is used in GB, and is emailed at 80% and when it is full. When it is full, new uploads wait and carry on once there is room. Nothing is deleted to make room.

The photographer can cancel at any time, and the plan runs to the end of the month they paid for. After a failed payment everything works for 14 days, then the plan ends. Once it has ended, its events take no new photos. Each one is deleted 90 days after its last day, or 30 days after the plan ended if that is later, and the days added by extending it are dropped. The photographer is told this before they extend and before they cancel, and emailed each event's new date. An event can then be bought on its own at the usual price, and takes photos again. The first monthly payment is refunded in full within 14 days, once for each photographer, from a button. The plan then ends at once, and each of its events is deleted 30 days after its last day, or 30 days after the refund if that is later, but never later than the date it already had. Later months aren't refunded.

Refunding an event bought after the plan ended puts it back on the ended plan, with no new photos and the date it had before paying. It leaves at least 7 days to download the photos, unless the event had less than that left while paid. If photos were added after paying, the event is deleted no later than 30 days after its last day, or 30 days after the refund if that is later.

Events and packs bought at the old prices, by number of guests, count as paid events. Events from before there were prices have no limit.

Payments go through Stripe's hosted Checkout page, so the app never sees a card number. Stripe charges us per payment, with no monthly fee, and a little more for the monthly plan.

## What is built

Photoji started from a working guest photo-sharing app, so much already exists:

- Sign-in by email link, events with a link and a printable QR code, table cards and a welcome sign.
- Uploads that resume and are never lost, thumbnails made in the browser, duplicates stored once.
- A photo grid, full-size view, download, zip of the whole event, albums, likes and comments.
- "Photos I'm in": a guest takes a selfie and sees the photos they are in. The photographer's browser finds the faces as photos are uploaded, and we store them encrypted with a key we never receive. The guest's phone downloads them and compares them with the selfie, so the selfie and the match stay on the phone. It still looks through any photo that has no face data yet, or all of them if the link lost its key, which is slower.
- A button on the gallery that sends the photographer a guest's name, contact and message, and a list of these requests for each event.
- A slideshow for a screen at the venue.
- A reveal time, so the photographer can publish the gallery when the edit is ready.
- Approval of guest uploads, an AI check for inappropriate photos, passwords and invite-only events.
- Company sites: a studio runs its events under its own name and address, such as photos.acme.com.
- One price for each event, packs, refunds from the event's page, local currencies, expiry warnings and the morning-after email.

A free event is kept for 30 days and a paid event for 90, counted from the event's last day, or from the day it was created if that is later or the event is dated more than two years ahead. A host can extend a paid event once, by 30 days, but not a free one, and gets warning emails 30 and 10 days before a paid event expires, or 7 and 2 days before a free one does. Events made or paid for before this rule keep the expiry date they had until their date is changed, so an event paid for back then keeps its year. Changing an event's date moves its expiry with it, earlier or later, but never to less than its usual 30 or 90 days from that day. Once an event holds more than 10 photos, a new date changes what guests see and leaves its expiry alone. Expired events and their photos are deleted for good.

Until the day before it starts, every event holds up to 10 photos, whoever adds them, so that nobody pays once and stores a gallery for years. More photos wait, and changing the date to today or earlier opens uploading at once. Events that held more than 10 photos before this rule keep them, with the expiry they had.

## Roadmap

In this order:

1. Photographer upload as the default. A new event takes photos from the photographer only. The photographer drags in a folder of thousands of photos, closes the laptop, comes back and it carries on. Letting guests add photos is a switch.
2. Face search that is fast at any size. Built, as described above. Still to check: that finding your photos in a 2,000-photo event takes under 10 seconds on a mid-range phone, which has only been timed on a laptop.
3. Your photos first. After the selfie the guest lands on their own photos, with "download all" and the phone's share sheet. Everyone's photos are one tap away when the photographer allows it.
4. The photographer's brand. Logo, name and colours on the gallery, the QR cards and the emails, for every photographer and not only company sites.
5. Book this photographer. A button on the gallery that sends the guest's name, contact and message to the photographer, who sees the requests for each event. Built.
6. The new pricing, as above, with the pricing page and the refund promise. Built.
7. A landing page for photographers that sells it in five seconds: what it does, that the selfie stays on the phone, and the price.
8. Ten real photographers using it free, in exchange for feedback. What they ask for decides what comes next.

## Out of scope

Native mobile apps. Public or discoverable events.

Face matching on a server, or across events.

Bundled tools that are not delivery: culling, editing, album design, a client database, invitations. Photographers already have tools for these.

For now, until customers ask: upload straight from the camera, a WhatsApp bot, video.
