import { canExtend, isStudioOver } from "../../core/event";
import { SHARE_ORIGIN } from "../../core/html";
import { EXTENSION_DAYS, PAID_KEPT_DAYS } from "../../core/kept-days";
import type { ExpiringEvent } from "./queries";

function whyItCannotBeKept(event: ExpiringEvent, now: number): string | null {
  if (isStudioOver(event, now)) return "Your Studio plan has ended, so download every photo you want to keep before then.";
  const isExtendedForGood = event.extended > 0 && !canExtend(event);
  return isExtendedForGood ? "You have already extended it, so download every photo you want to keep before then." : null;
}

function howOften(event: ExpiringEvent): string {
  if (event.plan === "studio") return `You can extend it by another ${EXTENSION_DAYS} days, as often as you like while you have the Studio plan.`;
  return `You can extend it once by another ${EXTENSION_DAYS} days.`;
}

function buyIt({ id, extended }: ExpiringEvent) {
  const intro = extended === 0 ? `Or buy this event on its own, then extend it once by another ${EXTENSION_DAYS} days:` : "Or buy this event on its own to add photos again:";
  return { intro, label: "Buy this event", url: `${SHARE_ORIGIN}/host/events/${id}/upgrade` };
}

export function warningWords(event: ExpiringEvent, expires: string, expiryDay: string, zip: string, now: number) {
  const whyNot = whyItCannotBeKept(event, now);
  if (whyNot !== null) {
    return {
      preheader: `Download the photos from ${event.name} before ${expiryDay}`,
      paragraphs: [expires, whyNot],
      button: { label: "Download a zip", url: zip },
      secondary: isStudioOver(event, now) ? buyIt(event) : null,
    };
  }
  const secondary = { intro: "Or download every photo first:", label: "Download a zip", url: zip };
  const hostPage = `${SHARE_ORIGIN}/host/events/${event.id}`;
  if (canExtend(event)) {
    return {
      preheader: `Extend ${event.name} or download its photos before ${expiryDay}`,
      paragraphs: [expires, howOften(event)],
      button: { label: "Extend the event", url: hostPage },
      secondary,
    };
  }
  return {
    preheader: `Upgrade ${event.name} or download its photos before ${expiryDay}`,
    paragraphs: [expires, `A free event can’t be extended. A paid one is kept for ${PAID_KEPT_DAYS} days after its last day, and you can extend it once by another ${EXTENSION_DAYS} days.`],
    button: { label: "Upgrade the event", url: `${hostPage}/upgrade` },
    secondary,
  };
}
