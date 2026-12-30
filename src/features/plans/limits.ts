import { emailBody, emailCompany, type EmailContent } from "../../core/email";
import { findEmailCover } from "../../core/email-cover/queries";
import { sendHostEmail } from "../../core/host-email";
import { withSiteTheme } from "../../core/event-look";
import type { Plan } from "../../core/event";
import { PAID_KEPT_DAYS } from "../../core/kept-days";
import { STUDIO_FULL } from "../../core/studio-room";
import { isStudioOn, onSaleFor, type OnSale } from "../../core/studio-sale";
import { formatCount, SHARE_ORIGIN } from "../../core/html";
import { releasePhotoLimitEmail, takeFailedLimitEmails } from "./limit-retry/queries";
import { claimPhotoLimitEmail, type PhotoLimitEvent } from "./photo-limit/queries";
import { canUpgrade, FREE_PHOTOS, nearPhotoLimit, PAID_PHOTOS, photoLimit } from "./plan";

export function studioOverMessage(isHost: boolean, isStudioSold: boolean): string {
  if (!isHost) return "This event has stopped taking new photos.";
  const over = "Your plan has ended, so this event takes no new photos. The photos already here stay until the event expires.";
  return isStudioSold ? `${over} To add more, start the plan again from the event’s page.` : `${over} To add more, buy this event on its own from its page.`;
}

const GUEST_FULL = "This event is full. The host can make room for more photos.";

export function studioFullMessage(isHost: boolean): string {
  if (!isHost) return GUEST_FULL;
  return `${STUDIO_FULL}. Delete an event or photos you don’t need to make room, or wait for an event to expire.`;
}

const FREE_ROOM = formatCount(FREE_PHOTOS);
const FREE_EVENT_FULL: Record<OnSale, string> = {
  event: `This event is full. A free event has room for ${FREE_ROOM} photos. Upgrade it for room for ${formatCount(PAID_PHOTOS)}, or delete photos you don’t need.`,
  plan: `This event is full. A free event has room for ${FREE_ROOM} photos. Start the monthly plan for room for ${formatCount(PAID_PHOTOS)} in each event, or delete photos you don’t need.`,
  nothing: `This event is full. A free event has room for ${FREE_ROOM} photos. To add more, delete photos you don’t need.`,
};

// What to tell someone adding a photo to an event with no room for it. Only a host hears how to make room.
export function fullEventMessage(plan: Plan, isHost: boolean, onSale: OnSale): string {
  if (!isHost) return GUEST_FULL;
  if (canUpgrade(plan)) return FREE_EVENT_FULL[onSale];
  return `This event is full. A paid event has room for ${formatCount(PAID_PHOTOS)} photos. To add more, delete photos you don’t need.`;
}

export function isNearPhotoLimit(plan: Plan, photoCount: number): boolean {
  const limit = photoLimit(plan);
  return limit !== null && photoCount >= nearPhotoLimit(limit);
}

const MAKE_ROOM = "To make room, delete photos you don’t need.";
const MORE_ROOM: Record<OnSale, { words: string; button: string } | null> = {
  event: { words: `Upgrade it once and it holds up to ${formatCount(PAID_PHOTOS)} photos and is kept for ${PAID_KEPT_DAYS} days after its last day. Or delete photos you don’t need.`, button: "Upgrade your event" },
  plan: { words: `Start the monthly plan, and every event you shoot holds up to ${formatCount(PAID_PHOTOS)} photos and is kept for ${PAID_KEPT_DAYS} days after its last day. Or delete photos you don’t need.`, button: "Start the plan" },
  nothing: null,
};

function nearLimitEmail(event: PhotoLimitEvent, limit: number, onSale: OnSale): { subject: string; content: EmailContent } {
  const isFree = canUpgrade(event.plan);
  const room = `room for ${formatCount(limit)}`;
  const eventUrl = `${SHARE_ORIGIN}/host/events/${event.id}`;
  const moreRoom = isFree ? MORE_ROOM[onSale] : null;
  return {
    subject: `Running out of room for photos: ${event.name}`,
    content: {
      preheader: `Your event has ${room} photos.`,
      eventName: event.name,
      company: emailCompany(withSiteTheme(event)),
      paragraphs: [
        `"${event.name}" has reached ${formatCount(nearPhotoLimit(limit))} photos, and a ${isFree ? "free" : "paid"} event has ${room}.`,
        "Once it’s full, nobody can add another photo until there’s room. The photos already there are safe.",
        moreRoom === null ? MAKE_ROOM : moreRoom.words,
      ],
      button: moreRoom === null ? { label: "Open your event", url: eventUrl } : { label: moreRoom.button, url: `${eventUrl}/upgrade` },
    },
  };
}

// Emails the host once per plan when the event has used most of its room for photos. Call after storing a photo.
// A failed send never fails the upload. Its claim is released, so the next photo or retryFailedLimitEmails tries again.
export async function emailHostNearPhotoLimit(env: Env, eventId: number, plan: Plan): Promise<void> {
  const limit = photoLimit(plan);
  if (limit === null) return;
  const event = await claimPhotoLimitEmail(env, eventId, plan, nearPhotoLimit(limit));
  if (!event) return;
  const { subject, content } = nearLimitEmail(event, limit, onSaleFor(event, isStudioOn(env)));
  const cover = await findEmailCover(env, eventId);
  const isSent = await sendHostEmail(env, "photo-limit", eventId, { subject, ...emailBody({ ...content, cover }) }).catch(() => false);
  if (!isSent) await releasePhotoLimitEmail(env, eventId, plan);
}

// Tries again the emails that failed to send, so the host hears even when no other photo arrives.
// The claim still decides what goes, so an email that got through since, or is about a plan the event has left, is never sent.
export async function retryFailedLimitEmails(env: Env): Promise<void> {
  for (const { eventId, plan } of await takeFailedLimitEmails(env)) await emailHostNearPhotoLimit(env, eventId, plan);
}
