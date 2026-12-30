import { canExtend, isStudioOver } from "../../core/event";
import { SHARE_ORIGIN } from "../../core/html";
import { EXTENSION_DAYS, PAID_KEPT_DAYS } from "../../core/kept-days";
import type { OnSale } from "../../core/studio-sale";
import type { ExpiringEvent } from "./queries";

function whyItCannotBeKept(event: ExpiringEvent, now: number): string {
  if (isStudioOver(event, now)) return "Your plan has ended, so download every photo you want to keep before then.";
  if (event.extended > 0) return "You have already extended it, so download every photo you want to keep before then.";
  return "A free event can’t be extended, so download every photo you want to keep before then.";
}

function howOften(event: ExpiringEvent): string {
  if (event.plan === "studio") return `You can extend it by another ${EXTENSION_DAYS} days, as often as you like while you have the monthly plan.`;
  return `You can extend it once by another ${EXTENSION_DAYS} days.`;
}

const upgradeUrl = ({ id }: ExpiringEvent) => `${SHARE_ORIGIN}/host/events/${id}/upgrade`;

function comeBack(event: ExpiringEvent, onSale: OnSale) {
  if (onSale === "plan") return { intro: `Or start the plan again, then extend this event by another ${EXTENSION_DAYS} days:`, label: "Start the plan again", url: upgradeUrl(event) };
  if (event.extended > 0) return null;
  return { intro: `Or buy this event on its own, then extend it once by another ${EXTENSION_DAYS} days:`, label: "Buy this event", url: upgradeUrl(event) };
}

const LONGER_FOR_FREE_EVENTS = {
  event: { start: "Upgrade", words: `A free event can’t be extended. A paid one is kept for ${PAID_KEPT_DAYS} days after its last day, and you can extend it once by another ${EXTENSION_DAYS} days.`, label: "Upgrade the event" },
  plan: { start: "Start the monthly plan to keep", words: `A free event can’t be extended. With the monthly plan it’s kept for ${PAID_KEPT_DAYS} days after its last day, and you can extend it by another ${EXTENSION_DAYS} days as often as you like.`, label: "Start the plan" },
};

function longerForFree(event: ExpiringEvent, onSale: OnSale) {
  if (event.plan !== "free" || onSale === "nothing") return null;
  const isExtendedForGood = onSale === "event" && event.extended > 0;
  return isExtendedForGood ? null : LONGER_FOR_FREE_EVENTS[onSale];
}

export function warningWords(event: ExpiringEvent, { expires, expiryDay, zip, now, onSale }: { expires: string; expiryDay: string; zip: string; now: number; onSale: OnSale }) {
  const longer = longerForFree(event, onSale);
  const secondary = { intro: "Or download every photo first:", label: "Download a zip", url: zip };
  if (longer) {
    return {
      preheader: `${longer.start} ${event.name} or download its photos before ${expiryDay}`,
      paragraphs: [expires, longer.words],
      button: { label: longer.label, url: upgradeUrl(event) },
      secondary,
    };
  }
  if (canExtend(event)) {
    return {
      preheader: `Extend ${event.name} or download its photos before ${expiryDay}`,
      paragraphs: [expires, howOften(event)],
      button: { label: "Extend the event", url: `${SHARE_ORIGIN}/host/events/${event.id}` },
      secondary,
    };
  }
  return {
    preheader: `Download the photos from ${event.name} before ${expiryDay}`,
    paragraphs: [expires, whyItCannotBeKept(event, now)],
    button: { label: "Download a zip", url: zip },
    secondary: isStudioOver(event, now) ? comeBack(event, onSale) : null,
  };
}
