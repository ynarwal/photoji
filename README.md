# Photoji

Share photos from a wedding, trip or party in one place. Guests scan a QR code, upload from their phone and see everyone's photos. It runs on Cloudflare Workers.

```
npm install && npm run dev
```

Run `npm test` and `npm run typecheck` before pushing.

`npm run seed` fills your local database and bucket with the same five test events every time (a busy wedding, an empty event, a long name with photos awaiting approval, an event only the host adds photos to and one about to expire). It prints each guest link and a one-use host sign-in link. Running it again resets those events.

What to build lives in `PRODUCT.md`. GitHub Actions tests every pull request and deploys every push to `main`; `docs/ci.md` explains the checks and the secrets they need.

## Your domain

The site's domain and the address it sends email from are not in the code. Each deploy from `main` takes them from two repository secrets, and fails early if either is missing:

```
gh secret set SITE_DOMAIN --body photos.example.com
gh secret set EMAIL_FROM --body photos@example.com
```

`SITE_DOMAIN` is a bare host name, without `https://`. The deploy attaches it to the Worker as a custom domain, so it must be on a zone in your Cloudflare account. `EMAIL_FROM` is a bare address on a domain you have verified in Resend. The privacy page also shows it as the contact address. Locally, links use `http://localhost:8787` and email comes from `hello@example.test`, the defaults in `wrangler.jsonc`.

### Moving to a new domain

`REDIRECT_DOMAIN` is an optional second address that sends visitors to the same page on `SITE_DOMAIN`, so printed QR codes and shared links keep working after a move. Someone who has used that address before stays on it, because their sign-in, their own photos and any unsent uploads are stored in the browser under it.

The Cloudflare token needs access to both zones. Move in two steps, so a problem with the new domain never takes the site down:

1. Set `REDIRECT_DOMAIN` to the new domain and deploy. Open it and check that it lands on the current site.
2. Set `SITE_DOMAIN` to the new domain and `REDIRECT_DOMAIN` to the old one, and deploy again.

Keep `REDIRECT_DOMAIN` set after that. A deploy without it detaches the old address.

## Going live

Payments and email need three secrets. Add `RESEND_API_KEY` and `STRIPE_SECRET_KEY` as repository secrets on GitHub. Each deploy copies them to the live Worker, so to change one, update it on GitHub and deploy again. Deleting one on GitHub leaves the live copy in place.

Set the third with Wrangler and paste the value when asked:

```
npx wrangler secret put STRIPE_WEBHOOK_SECRET
```

`STRIPE_SECRET_KEY` is the live secret key from the Stripe dashboard. `RESEND_API_KEY` is the Resend key for the domain `EMAIL_FROM` is on.

`STRIPE_WEBHOOK_SECRET` is the signing secret of a webhook endpoint you add in Stripe. Point it at `https://<your domain>/stripe/webhook` and turn on these four events:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `charge.refunded`
- `charge.dispute.closed`

Without the first two, a host pays and the event never upgrades. Without the third, a refund you make in the Stripe dashboard leaves the event on its paid plan and a refunded pack keeps its credits. Without the fourth, a dispute the host wins with their bank does the same.

`/health` reports `payments_configured` and `email_configured` as true or false, never the values. After each deploy, CI reads them and the run goes red if either is false. That deploy is not rolled back, because the version before has the same secret missing.

A photographer refunds an event from its page, within 14 days of paying. You can also refund any payment in the Stripe dashboard. Either way a full refund moves the event back to the free plan. Its photos and settings stay as they are, and nobody can add photos while it holds 200 or more. It then expires 30 days after its last day, or 30 days after the refund if that is later, but never later than the date it already had. The photographer gets one email with the new date. A partial refund changes nothing. A payment that bought nothing (a second payment for the same event, or one for a deleted event) is refunded by the webhook itself. A dispute the host wins with their bank (Stripe says the dispute was lost) counts as a full refund of that payment. A dispute that is opened, or that we win, changes nothing.

The Stripe account can be shared with another site. Stripe sends every payment to every webhook, so each payment made here carries the site's hostname, and the webhook answers 204 to one without it and changes nothing. After a move to a new domain, set `REDIRECT_DOMAIN` to the old one: payments started just before the move carry the old hostname, and count only while the site still knows it. Payments already recorded can be refunded whatever hostname they carry.

## Feature flags and R2 secrets on the live site

Feature flags are Wrangler secrets, so switching one doesn't need a deploy. A flag is on only when its value is `on`. On the live site only `FEATURE_FLAG_STUDIO` is set, to `on` since 30 December 2026:

- `VAPID_PRIVATE_KEY` signs photo notifications. Without it they are off. `docs/notifications.md` explains the setup.
- `FEATURE_FLAG_PRESIGNED_URLS` lets browsers send and fetch photo files straight from R2. Without it they go through the Worker. `docs/presigned-urls.md` explains the setup.
- `FEATURE_FLAG_STUDIO` puts the monthly plan on sale and stops selling single events and packs. Without it only a host who has had the plan can open its pages. `docs/studio-plan.md` lists the Stripe events, permissions and settings it needs first.
- `R2_BUCKET_URL`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` are what presigned links need. Set all three before turning the flag on.

To switch a flag, pipe in the new value, then update this list:

```
printf off | npx wrangler secret put FEATURE_FLAG_PRESIGNED_URLS
```

For the R2 secrets, run `npx wrangler secret put R2_BUCKET_URL` (or one of the other two names) and paste the value when asked. Never write their values in this repo. `npx wrangler secret list` shows which secrets are set, but not their values.

## Post-deploy smoke test

`npm run smoke` checks a live site: guest page, upload, thumbnail, delete, and that another event's link gets 404. It needs a long-lived hidden event and these env variables:

- `SMOKE_SITE_URL`: the site, e.g. `https://photos.example.com`
- `SMOKE_EVENT_LINK`: the hidden smoke event's guest link
- `SMOKE_OTHER_EVENT_LINK` (optional): another event's link; defaults to an unknown token

The deploy job in `.github/workflows/ci.yml` runs it after the `/health` check and rolls the deploy back if it fails. It builds `SMOKE_SITE_URL` from `SITE_DOMAIN` and reads `SMOKE_EVENT_LINK` and `SMOKE_OTHER_EVENT_LINK` from repository secrets, and skips with a warning while `SMOKE_EVENT_LINK` is unset.
