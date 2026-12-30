# Product

Photoji saves event photographers time after a shoot. They drop in a folder, share one QR code, and guests find their own photos with a selfie. No app to install, no account for guests.

A photographer needs four things from it, and nothing more:

1. Get the photos off the laptop: drop in a folder and walk away.
2. Get each photo to the right person, so nobody has to message the photographer for it.
3. Get the next booking: their name on the gallery and a button to book them.
4. Find out which photos the client wants, as file names they can find in Lightroom.

**The test for every feature: does an event take under five minutes of the photographer's own time?** If a feature doesn't help with that, it stays out, or it waits under "More options".

The photographer is the customer. Guests never pay.

This file says what to build. It wins over every other input. Only the owner changes it; CI fails anyone else's pull request that edits it.

## Principles

- A guest gets from scanning the QR code to seeing their own photos in under 30 seconds.
- The selfie never leaves the guest's phone. Matching runs in the guest's browser, one event at a time. Nothing on our servers can tell who is in a photo.
- The event link is the permission. Anyone with it can view; nobody without it can see anything. The photographer can add a password or make the event invite-only.
- Photos belong to the event's people. Never make them visible outside the event.
- The photographer's name comes first. Galleries carry their brand and a way to book them. Ours stays small.
- A photographer goes from signing in to a printed QR code in two minutes, with nothing to install.
- One plan at one low price, shown before sign-up. Photoji should cost a photographer less than the time it saves on a single event.
- The plan covers its own hosting cost in normal use. Somebody who fills all 100 GB in their first month and leaves can cost us a dollar or two more than they paid, and we accept that. A new paid service needs a cost against income case first.

## Who uploads

The photographer uploads. That is the default for a new event. Under "More options" the photographer can also let guests add their own photos, which then work as they did before: guests type a name once, upload from their camera roll and see everyone's photos.

## Pricing

Free to try, then one monthly plan. Guests are never counted and never pay.

- Free: up to 200 photos, kept for 30 days. A photographer can have 5 free events at a time.
- The plan: $9, £7, €8 or A$14 a month for every event they shoot, up to 5,000 photos in each, kept for 90 days. It holds 100 GB, and there is no yearly price.

Visitors in the UK see pounds, visitors in the eurozone see euros, visitors in Australia see Australian dollars, and everyone else sees US dollars. Checkout charges the price the visitor saw, in that currency.

The slideshow, approval of guest uploads, the AI check, passwords, invite-only events and the reveal time come with the plan. Everything else, including finding your photos with a selfie, the photographer's own brand and the button to book them, is on every event.

A free event's page also invites its guests to create an event of their own with us. An event on the plan doesn't.

An event takes photos until it is full, whoever adds them. The photographer is told before an upload that won't fit. The photos that don't fit wait, and carry on by themselves once the photographer starts the plan. Photos an event already has stay until it expires.

The 5 free events are the ones that haven't expired. Events on the plan, paid events and events from before there were prices don't count. A photographer who has 5 can start the plan, delete one or wait for one to expire. Nobody loses an event for having more than 5.

While the plan runs, every event they make has every paid feature, and they can keep an event 30 days longer as often as they like. The free events they already have move to the plan. The plan belongs to one sign-in email.

The plan holds 100 GB, counting only the original photos in its events that haven't expired. The photographer sees how much is used in GB, and is emailed at 80% and when it is full. When it is full, new uploads wait and carry on once there is room. Nothing is deleted to make room.

The photographer can cancel at any time, and the plan runs to the end of the month they paid for. After a failed payment everything works for 14 days, then the plan ends. Once it has ended, its events take no new photos until the plan is started again. Each one is deleted 90 days after its last day, but no sooner than 30 days and no later than 90 days after the plan ended. The days added by extending it are dropped. The photographer is told this before they extend and before they cancel, and is emailed each event's new date.

The first monthly payment is refunded in full within 14 days, once for each photographer, from a button. The plan then ends at once, and each of its events is deleted 30 days after its last day, or 30 days after the refund if that is later, but never later than the date it already had or 90 days after the refund. Later months aren't refunded.

Until the plan is on sale, one event costs $19, £15, €17 or A$29, and packs of events are sold at a discount. Both stop being sold the day the plan starts. Anything already bought keeps working, on the terms it was sold with, including its refund.

Company sites aren't offered for now, and the plan doesn't cover their events.

Payments go through Stripe's hosted Checkout page, so the app never sees a card number. Stripe charges us for each payment, and a little more for a monthly plan.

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
- The monthly plan, refunds from a button, local currencies, expiry warnings and the morning-after email.

A free event is kept for 30 days and an event on the plan for 90, counted from the event's last day, or from the day it was created if that is later or the event is dated more than two years ahead. A free event can't be extended. The photographer gets warning emails 30 and 10 days before an event on the plan expires, or 7 and 2 days before a free one does. Events made or paid for before this rule keep the expiry date they had until their date is changed, so an event paid for back then keeps its year. Changing an event's date moves its expiry with it, earlier or later, but never to less than its usual 30 or 90 days from that day. Once an event holds more than 10 photos, a new date changes what guests see and leaves its expiry alone. Expired events and their photos are deleted for good.

Until the day before it starts, every event holds up to 10 photos, whoever adds them, so that nobody pays for one month and stores a gallery for years. More photos wait, and changing the date to today or earlier opens uploading at once. Events that held more than 10 photos before this rule keep them, with the expiry they had.

## Roadmap

In this order:

1. Keep the photographer's own file names, so that client favourites can list them.
2. The one plan, as above, in place of single events and packs.
3. A simpler app. An event's page shows adding photos, sharing them, bookings and favourites. Guest uploads, the slideshow, the reveal time, approval, and passwords and invites wait under "More options". Anything switched on stays in view.
4. Client favourites, from the likes we already have. The client opens the same link as every guest and taps the heart on the photos they want. The photographer sees who liked how many, picks the client and copies the file names, ready to find in Lightroom. No second link, and nothing new for the client to learn.
5. One real photographer on one real event, timed against the five-minute test. Then ten, using it free in exchange for feedback. What they ask for decides what comes next.

Still to check: that finding your photos in a 2,000-photo event takes under 10 seconds on a mid-range phone, which has only been timed on a laptop.

## Out of scope

Native mobile apps. Public or discoverable events.

Face matching on a server, or across events.

Tools that don't pass the five-minute test: sorting, editing, album design, a client database, contracts, invoices. Photographers already have tools for these.

For now, until photographers ask: upload straight from the camera, WhatsApp messages, video, a host inviting a photographer to their event.
