import type { Child } from "hono/jsx";
import { clientScriptUrl } from "../../../core/client-scripts";
import { DAY_MS } from "../../../core/event";
import { formatCount } from "../../../core/html";
import { AppBar, BACK_TO_EVENTS, HostMain } from "../../../core/host-layout";
import { EXTENSION_DAYS, FREE_KEPT_DAYS, KEPT_AFTER_PLAN, PAID_KEPT_DAYS } from "../../../core/kept-days";
import { Layout, renderPage } from "../../../core/layout";
import { STUDIO_GB } from "../../../core/studio-room";
import { PAID_PHOTOS } from "../plan";
import { REFUND_DAYS, studioPrice, type Currency } from "../prices";
import { dayOf } from "./emails";
import { STUDIO_PATH } from "../../../core/studio-sale";
import { StorageBar, STORAGE_CSS } from "./storage/bar";
import type { RefundableMonth, StudioEvent } from "./queries";
import { GRACE_DAYS, isRunning, type EndedPlan, type RunningPlan, type Studio, type WhyEnded } from "./state";
import { STUDIO_CSS } from "./styles";

export type StudioPageProps = {
  email: string;
  currency: Currency;
  studio: Studio | null;
  events: StudioEvent[];
  usedBytes: number;
  refundable: RefundableMonth | null;
  hadRefund: boolean;
  isConfirming: boolean;
  isRefunded: boolean;
  isOnSale: boolean;
};

export function studioPage(props: StudioPageProps): Promise<Response> {
  return renderPage(<StudioPage {...props} />);
}

function ManageLink({ isUrgent = false, children }: { isUrgent?: boolean; children: Child }) {
  return (
    <a class={isUrgent ? "manage" : "manage quiet"} href={`${STUDIO_PATH}/manage`}>
      {children}
    </a>
  );
}

function RefundForm({ paidAt }: { paidAt: number }) {
  const lastDay = dayOf(paidAt + REFUND_DAYS * DAY_MS);
  return (
    <form method="post" action={`${STUDIO_PATH}/refund`} class="refund">
      <p class="small">
        Changed your mind? You can get your first payment back until {lastDay}. The plan then ends at once: your events take no new photos, and each one is deleted {FREE_KEPT_DAYS} days after its last day, or {FREE_KEPT_DAYS} days after the refund if that is later, but never more than {PAID_KEPT_DAYS} days after it. You can do this once.
      </p>
      <button type="submit" class="secondary">
        Refund and end the plan
      </button>
    </form>
  );
}

const WHEN_IT_ENDS = `each event is deleted ${KEPT_AFTER_PLAN}, even one that hasn’t taken place yet. Any days you added by extending an event end with the plan.`;

function RunningCard({ plan, refundable }: { plan: RunningPlan; refundable: RefundableMonth | null }) {
  const refund = refundable ? <RefundForm paidAt={refundable.paidAt} /> : null;
  if (plan.state === "late") {
    return (
      <section class="card" aria-labelledby="plan-title" id="studio-late">
        <h2 id="plan-title">Your last payment didn’t go through</h2>
        <p>
          Everything keeps working until {dayOf(plan.worksUntil)}. Update your card before then to keep the plan. After that your events take no new photos, and {WHEN_IT_ENDS}
        </p>
        <ManageLink isUrgent>Update your card</ManageLink>
        {refund}
      </section>
    );
  }
  if (plan.state === "ending") {
    return (
      <section class="card" aria-labelledby="plan-title" id="studio-ending">
        <h2 id="plan-title">Your plan ends on {dayOf(plan.worksUntil)}</h2>
        <p>
          Until then everything works as before. After that your events take no new photos, and {WHEN_IT_ENDS}
        </p>
        <p>Changed your mind? You can keep the plan on Stripe until then.</p>
        <ManageLink>Manage your plan</ManageLink>
        {refund}
      </section>
    );
  }
  return (
    <section class="card" aria-labelledby="plan-title" id="studio-active">
      <h2 id="plan-title">You’re on the monthly plan</h2>
      <p>
        Every new event you make has room for {formatCount(PAID_PHOTOS)} photos and every feature. Your next payment is on {dayOf(plan.paidUntil)}.
      </p>
      <p>Cancel, change your card or see invoices on Stripe. If you cancel, everything works until the end of the month you’ve paid for. After that your events take no new photos, and {WHEN_IT_ENDS}</p>
      <ManageLink>Manage your plan</ManageLink>
      {refund}
    </section>
  );
}

const ENDED_WORDS: Record<WhyEnded, string> = {
  cancelled: "You cancelled it, and you won’t be charged again.",
  unpaid: "The payment didn’t go through. You won’t be charged again.",
  refunded: "Your payment was refunded, and you won’t be charged again.",
};

function EndedCard({ plan, events, isOnSale }: { plan: EndedPlan; events: StudioEvent[]; isOnSale: boolean }) {
  const howToAdd = isOnSale ? "start the plan again" : "buy an event on its own from its page";
  return (
    <section class="card" aria-labelledby="plan-title" id="studio-ended">
      <h2 id="plan-title">Your plan ended on {dayOf(plan.worksUntil)}</h2>
      <p>{ENDED_WORDS[plan.whyEnded]}</p>
      {events.length > 0 ? (
        <>
          <p>These events take no new photos, and are deleted for good on these dates. Download what you want to keep, or {howToAdd} to add photos again.</p>
          <dl class="kept">
            {events.map((event) => (
              <div>
                <dt>
                  <a href={`/host/events/${event.id}`}>{event.name}</a>
                </dt>
                <dd>{dayOf(event.expires_at)}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
    </section>
  );
}

function Offer({ email, currency, hadRefund, isAgain }: Pick<StudioPageProps, "email" | "currency" | "hadRefund"> & { isAgain: boolean }) {
  const refund = hadRefund ? "You’ve had one refund, so payments from now on aren’t refunded." : `Changed your mind? Get your first payment back within ${REFUND_DAYS} days. Later months aren’t refunded.`;
  return (
    <section class="card" aria-labelledby="offer-title" id="studio-offer">
      <h2 id="offer-title">Every event you shoot, on one plan</h2>
      <p class="month">
        <b>{studioPrice(currency)}</b> a month
      </p>
      <ul class="included">
        <li>As many events as you like, with up to {formatCount(PAID_PHOTOS)} photos each</li>
        <li>{STUDIO_GB} GB for the original photos in all your events together</li>
        <li>Slideshow, approval, password, invite-only and the surprise reveal</li>
        <li>
          Kept for {PAID_KEPT_DAYS} days after the last day, and {EXTENSION_DAYS} days longer whenever you ask
        </li>
        <li>{isAgain ? "Your events take new photos again" : "The free events you have now move to the plan"}</li>
      </ul>
      <form method="post" action={STUDIO_PATH}>
        <input type="hidden" name="currency" value={currency} />
        <button type="submit">{isAgain ? "Start the plan again" : "Start the plan"}</button>
      </form>
      <p class="small">
        You pay on Stripe, once a month, and the plan belongs to {email}. Cancel any time and it runs to the end of the month you’ve paid for. If a payment fails, you have {GRACE_DAYS} days to fix it. {refund}
      </p>
    </section>
  );
}

function Confirming() {
  return (
    <p role="status" id="payment-confirming">
      Thanks. Stripe is confirming your payment, and your plan starts as soon as it does.
      <script type="module" src={clientScriptUrl("payment-confirming")} />
    </p>
  );
}

function PlanNow({ studio, events, usedBytes, refundable, isConfirming, isOnSale, ...offer }: StudioPageProps) {
  if (studio && isRunning(studio)) {
    return (
      <>
        <StorageBar usedBytes={usedBytes} />
        <RunningCard plan={studio} refundable={refundable} />
      </>
    );
  }
  const hasEnded = studio !== null && studio.state !== "none";
  const isClosing = studio?.state === "stopping";
  return (
    <>
      {isConfirming ? <Confirming /> : null}
      {hasEnded ? <EndedCard plan={studio} events={events} isOnSale={isOnSale} /> : null}
      {isOnSale && isClosing ? <p id="studio-closing">Stripe is still closing your old plan. You can start a new one in a few minutes.</p> : null}
      {isOnSale && !isConfirming && !isClosing ? <Offer {...offer} isAgain={hasEnded} /> : null}
    </>
  );
}

function StudioPage(props: StudioPageProps) {
  return (
    <Layout title="Monthly plan" css={STUDIO_CSS + STORAGE_CSS} bodyClass="host">
      <AppBar title="Monthly plan" back={BACK_TO_EVENTS} />
      <HostMain>
        <div class="studio">
          {props.isRefunded ? (
            <p role="status" id="studio-refunded">
              Your refund is on its way. Stripe gives the money back to the card you paid with, which usually takes 5 to 10 days.
            </p>
          ) : null}
          <PlanNow {...props} />
        </div>
      </HostMain>
    </Layout>
  );
}
