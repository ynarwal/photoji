import { emailBody } from "../../core/email";
import { findEmailCover } from "../../core/email-cover/queries";
import { sendHostEmail } from "../../core/host-email";
import { formatEventDate, SHARE_ORIGIN } from "../../core/html";
import { PAID_KEPT_DAYS } from "../../core/kept-days";
import { downloadLink, expiryDate } from "../expiry";
import type { RefundedEvent } from "./queries";

type RefundedTo = "free" | "studio";

function wordsForFree(event: RefundedEvent, expiryDay: string) {
  return {
    subject: `Free again, and deleted on ${expiryDay}: ${event.name}`,
    preheader: `Download the photos from ${event.name} before ${expiryDay}, or upgrade it again`,
    paragraphs: [
      `Your payment for "${event.name}" was refunded, so it’s a free event again.`,
      `The event and all its photos will be deleted for good on ${expiryDay}.`,
      `To keep the photos, download them all before then, or upgrade the event again. A paid event is kept for ${PAID_KEPT_DAYS} days after its last day.`,
    ],
    secondary: { intro: "Or keep the event longer:", label: "Upgrade it again", url: `${SHARE_ORIGIN}/host/events/${event.id}/upgrade` },
  };
}

function wordsForStudio(event: RefundedEvent, expiryDay: string) {
  const refunded = `Your payment for "${event.name}" was refunded`;
  const words = { subject: `Refunded, and deleted on ${expiryDay}: ${event.name}`, preheader: `Download the photos from ${event.name} before ${expiryDay}` };
  const deleted = `The event and all its photos will be deleted for good on ${expiryDay}.`;
  if (event.isCovered) {
    const secondary = { intro: "Or keep the event longer:", label: "Extend it", url: `${SHARE_ORIGIN}/host/events/${event.id}` };
    return { ...words, paragraphs: [`${refunded}, and your Studio plan covers it now.`, `${deleted} You can extend it while you have the plan.`], secondary };
  }
  return { ...words, paragraphs: [`${refunded}. It’s back to how it was when your Studio plan ended, so it takes no new photos.`, `${deleted} Download them before then.`], secondary: null };
}

async function sendRefundEmail(env: Env, event: RefundedEvent, refundedTo: RefundedTo): Promise<boolean> {
  const expiryDay = formatEventDate(expiryDate(event));
  const cover = await findEmailCover(env, event.id);
  const { subject, ...words } = refundedTo === "studio" ? wordsForStudio(event, expiryDay) : wordsForFree(event, expiryDay);
  return sendHostEmail(env, "event-refunded", event.id, {
    subject,
    ...emailBody({ eventName: event.name, cover, ...words, button: { label: "Download every photo", url: await downloadLink(env, event) } }),
  });
}

export async function emailHostAboutRefund(env: Env, event: RefundedEvent, refundedTo: RefundedTo): Promise<void> {
  const isAlreadyExpired = event.expires_at <= Date.now();
  if (isAlreadyExpired) return;
  try {
    await sendRefundEmail(env, event, refundedTo);
  } catch (error) {
    console.error(`event-refunded email for event ${event.id} not sent: ${error instanceof Error ? error.message : "unknown error"}`);
  }
}
