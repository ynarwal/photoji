import { emailBody, sendEmail, type EmailContent, type EmailKind } from "../../../core/email";
import { formatCount, formatEventDate, SHARE_ORIGIN } from "../../../core/html";
import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../../../core/kept-days";
import { STUDIO_GB } from "../../../core/studio-room";
import { expiryDate } from "../../expiry";
import { PAID_PHOTOS } from "../plan";
import { REFUND_DAYS } from "../prices";
import { isStudioOn, STUDIO_PATH } from "./flag";
import { claimNews, findRefundableMonth, findStudio, findStudioEvents, releaseNews, type StudioEvent } from "./queries";
import { isRunning, type EndedStudio, type RunningStudio, type WhyEnded } from "./state";

const STUDIO_URL = `${SHARE_ORIGIN}/login?next=${encodeURIComponent(STUDIO_PATH)}`;

type StudioEmail = { kind: EmailKind; subject: string; content: EmailContent };

export function dayOf(time: number): string {
  return formatEventDate(expiryDate({ expires_at: time }));
}

function startedEmail({ paidUntil }: RunningStudio, isRefundable: boolean): StudioEmail {
  const refund = isRefundable ? ` Changed your mind? Your first payment comes back in full if you ask within ${REFUND_DAYS} days, on the same page.` : "";
  return {
    kind: "studio-started",
    subject: "Your Studio plan has started",
    content: {
      preheader: `Every event you make has room for ${formatCount(PAID_PHOTOS)} photos`,
      paragraphs: [
        `Thanks, your Studio plan has started. Every new event you make has room for ${formatCount(PAID_PHOTOS)} photos, every paid feature, and is kept for ${PAID_KEPT_DAYS} days after its last day. You can keep an event longer as often as you like. All your events together have room for ${STUDIO_GB} GB of original photos.`,
        "The free events you already had are on the plan now too. Events you paid for on their own stay as they were.",
        `Your next payment is on ${dayOf(paidUntil)}. You can cancel at any time.${refund}`,
      ],
      button: { label: "Open your Studio plan", url: STUDIO_URL },
    },
  };
}

function lateEmail({ worksUntil }: RunningStudio): StudioEmail {
  const stopDay = dayOf(worksUntil);
  return {
    kind: "studio-payment-failed",
    subject: `Your Studio payment failed. Everything works until ${stopDay}`,
    content: {
      preheader: `Update your card before ${stopDay} to keep your plan`,
      paragraphs: [
        "We couldn’t take this month’s payment for your Studio plan. This often happens when a card has expired or been replaced.",
        `Nothing has changed yet. Your events keep working until ${stopDay}.`,
        `If the payment hasn’t gone through by then, your plan ends. Your events then take no new photos, and are deleted on their usual date, or ${FREE_KEPT_DAYS} days after the plan ends if that is later. Any days you added by extending an event end with the plan.`,
      ],
      button: { label: "Update your card", url: STUDIO_URL },
    },
  };
}

const ENDED: Record<WhyEnded, { subject: string; words: string }> = {
  cancelled: { subject: "Your Studio plan has ended", words: "Your Studio plan has ended, as you asked, and you won’t be charged again." },
  unpaid: { subject: "Your Studio plan has ended, because the payment didn’t go through", words: "Your Studio plan has ended, because we couldn’t take the payment. You won’t be charged again." },
  refunded: { subject: "Your Studio payment is refunded, and the plan has ended", words: "Your Studio payment was refunded, so the plan has ended. You won’t be charged again." },
};

function eventLines(events: StudioEvent[]): string[] {
  return events.map((event) => `${event.name}: ${dayOf(event.expires_at)}`);
}

function endedEmail({ whyEnded }: EndedStudio, events: StudioEvent[], isOnSale: boolean): StudioEmail {
  const { subject, words } = ENDED[whyEnded];
  const whatHappens = [
    "Your events take no new photos now. Guests can still see and download the photos that are there.",
    "Each event and all its photos are deleted for good on the date below. Any days you added by extending an event ended with the plan. Download everything you want to keep before then.",
    ...eventLines(events),
  ];
  return {
    kind: "studio-ended",
    subject,
    content: {
      preheader: events.length > 0 ? "See when each of your events is deleted" : words,
      paragraphs: [words, ...(events.length > 0 ? whatHappens : [])],
      button: { label: "Open your events", url: `${SHARE_ORIGIN}/host` },
      secondary: isOnSale ? { intro: "Want it back?", label: "Start the Studio plan again", url: STUDIO_URL } : null,
    },
  };
}

async function sendNews(env: Env, studioId: number, now: number): Promise<boolean> {
  const studio = await findStudio(env, studioId);
  if (!studio || studio.state === "none") return true;
  const email = await newsEmail(env, studio, now);
  return sendEmail(env, email.kind, { to: studio.email, subject: email.subject, ...emailBody(email.content) });
}

async function newsEmail(env: Env, studio: RunningStudio | EndedStudio, now: number): Promise<StudioEmail> {
  if (!isRunning(studio)) return endedEmail(studio, await findStudioEvents(env, studio.id, now), isStudioOn(env));
  if (studio.state === "late") return lateEmail(studio);
  return startedEmail(studio, (await findRefundableMonth(env, studio.email, now)) !== null);
}

export async function tellStudio(env: Env, studioId: number, now: number): Promise<void> {
  try {
    const until = await claimNews(env, studioId, now);
    if (until === null) return;
    const isSent = await sendNews(env, studioId, now).catch(() => false);
    if (!isSent) await releaseNews(env, studioId, until);
  } catch (error) {
    console.error(`the email about studio ${studioId} was not sent: ${error instanceof Error ? error.message : "unknown error"}`);
  }
}
