import { emailBody } from "../../core/email";
import { findEmailCover } from "../../core/email-cover/queries";
import { sendHostEmail } from "../../core/host-email";
import { formatEventDate, SHARE_ORIGIN } from "../../core/html";
import { PAID_KEPT_DAYS } from "../../core/kept-days";
import { downloadLink, expiryDate } from "../expiry";
import type { RefundedEvent } from "./queries";

async function sendRefundEmail(env: Env, event: RefundedEvent): Promise<boolean> {
  const expiryDay = formatEventDate(expiryDate(event));
  const cover = await findEmailCover(env, event.id);
  return sendHostEmail(env, "event-refunded", event.id, {
    subject: `Free again, and deleted on ${expiryDay}: ${event.name}`,
    ...emailBody({
      preheader: `Download the photos from ${event.name} before ${expiryDay}, or upgrade it again`,
      eventName: event.name,
      cover,
      paragraphs: [
        `Your payment for "${event.name}" was refunded, so it’s a free event again.`,
        `The event and all its photos will be deleted for good on ${expiryDay}.`,
        `To keep the photos, download them all before then, or upgrade the event again. A paid event is kept for ${PAID_KEPT_DAYS} days after its last day.`,
      ],
      button: { label: "Download every photo", url: await downloadLink(env, event) },
      secondary: { intro: "Or keep the event longer:", label: "Upgrade it again", url: `${SHARE_ORIGIN}/host/events/${event.id}/upgrade` },
    }),
  });
}

export async function emailHostAboutRefund(env: Env, event: RefundedEvent): Promise<void> {
  const isAlreadyExpired = event.expires_at <= Date.now();
  if (isAlreadyExpired) return;
  try {
    await sendRefundEmail(env, event);
  } catch (error) {
    console.error(`event-refunded email for event ${event.id} not sent: ${error instanceof Error ? error.message : "unknown error"}`);
  }
}
