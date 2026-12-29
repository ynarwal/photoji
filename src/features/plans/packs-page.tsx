import { clientScriptUrl } from "../../core/client-scripts";
import { PAID_KEPT_DAYS } from "../../core/kept-days";
import { formatCount } from "../../core/html";
import { AppBar, BACK_TO_EVENTS, HostMain } from "../../core/host-layout";
import { Layout, renderPage } from "../../core/layout";
import { PackPicker } from "./pack-picker";
import type { RefundablePack } from "./pack-refunds/queries";
import type { PackCount } from "./packs";
import { PACKS_CSS } from "./packs-styles";
import { PAID_PHOTOS } from "./plan";
import { REFUND_DAYS, type Currency } from "./prices";
import type { PackCredits } from "./queries";
import { STUDIO_PATH } from "./studio/flag";

type PacksPageProps = {
  isSold: boolean;
  email: string;
  currency: Currency;
  start: PackCount;
  credits: PackCredits;
  refundable: RefundablePack[];
  isReturning: boolean;
  isRefunded: boolean;
};

export function packsPage(props: PacksPageProps): Promise<Response> {
  return renderPage(<PacksPage {...props} />);
}

function ReturnNote({ arrived }: { arrived: number }) {
  if (arrived === 0) {
    return (
      <p role="status" id="pack-confirming">
        Thanks. Stripe is confirming your payment, and your events appear here as soon as it does.
        <script type="module" src={clientScriptUrl("payment-confirming")} />
      </p>
    );
  }
  return (
    <p role="status" id="pack-done">
      Thanks, your payment went through. Your {arrived} events are ready to use.
    </p>
  );
}

function daysLeft({ daysLeft: days }: RefundablePack): string {
  return days === 1 ? "1 more day" : `${days} more days`;
}

function RefundOnlyPack({ pack }: { pack: RefundablePack }) {
  return (
    <form method="post" action="/host/packs/refund" class="refund">
      <input type="hidden" name="pack" value={pack.sessionId} />
      <p class="small">
        Changed your mind? You haven’t used any events from your pack, so you can get a full refund for {daysLeft(pack)}. Refunding it takes away its {pack.events} events.
      </p>
      <button type="submit" class="secondary">
        Refund your pack
      </button>
    </form>
  );
}

function RefundPacks({ packs }: { packs: RefundablePack[] }) {
  const [only] = packs;
  if (!only) return null;
  if (packs.length === 1) return <RefundOnlyPack pack={only} />;
  return (
    <div class="refund">
      <p class="small">Changed your mind? You haven’t used any events from these packs, so you can get a full refund for each one. Refunding a pack takes away the events in it.</p>
      {packs.map((pack) => (
        <form method="post" action="/host/packs/refund" class="refund-row">
          <input type="hidden" name="pack" value={pack.sessionId} />
          <span>
            {pack.events} events <small>{daysLeft(pack)}</small>
          </span>
          <button type="submit" class="secondary" aria-label={`Refund ${pack.events} events`}>
            Refund
          </button>
        </form>
      ))}
    </div>
  );
}

function PrepaidEventsCard({ credits, refundable }: { credits: PackCredits; refundable: RefundablePack[] }) {
  return (
    <section class="card" aria-label="Your prepaid events">
      <p id="pack-left">
        <b>{credits.left}</b> of {credits.total} prepaid events left
      </p>
      {credits.left > 0 ? <p class="small">To use one, open an event and choose Upgrade.</p> : null}
      <RefundPacks packs={refundable} />
    </section>
  );
}

function BuyPack({ email, currency, start }: { email: string; currency: Currency; start: PackCount }) {
  return (
    <section class="card" aria-labelledby="pack-title">
      <h2 id="pack-title">Buy events ahead, pay less for each</h2>
      <p>For photographers who shoot often. Each event holds up to {formatCount(PAID_PHOTOS)} photos, has every paid feature and is kept for {PAID_KEPT_DAYS} days after its last day.</p>
      <PackPicker currency={currency} start={start} isSignedIn />
      <p class="small">
        Pay once, on Stripe. Unused events never expire, and they belong to {email}. Changed your mind? Get a full refund within {REFUND_DAYS} days if you haven’t used any.
      </p>
      <script type="module" src={clientScriptUrl("pack-picker")} />
    </section>
  );
}

function NoLongerSold() {
  return (
    <section class="card" aria-labelledby="pack-title" id="packs-over">
      <h2 id="pack-title">We no longer sell event packs</h2>
      <p>The events you’ve already paid for never expire, and work as before.</p>
      <p>
        Shooting often? <a href={STUDIO_PATH}>See the Studio plan</a>, which covers every event you make for one price a month.
      </p>
    </section>
  );
}

function PacksPage({ isSold, email, currency, start, credits, refundable, isReturning, isRefunded }: PacksPageProps) {
  return (
    <Layout title="Event packs" css={PACKS_CSS} bodyClass="host">
      <AppBar title="Event packs" back={BACK_TO_EVENTS} />
      <HostMain>
        <div class="packs">
          {isReturning ? <ReturnNote arrived={credits.arrived} /> : null}
          {isRefunded ? (
            <p role="status" id="pack-refunded">
              Your refund is on its way. Stripe gives the money back to the card you paid with, which usually takes 5 to 10 days.
            </p>
          ) : null}
          {credits.total > 0 ? <PrepaidEventsCard credits={credits} refundable={refundable} /> : null}
          {isSold ? <BuyPack email={email} currency={currency} start={start} /> : <NoLongerSold />}
        </div>
      </HostMain>
    </Layout>
  );
}
