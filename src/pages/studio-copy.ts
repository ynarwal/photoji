import { EXTENSION_DAYS, FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../core/kept-days";
import { formatCount } from "../core/html";
import { STUDIO_GB } from "../core/studio-room";
import { eventPrice, FREE_PHOTOS, GRACE_DAYS, PAID_PHOTOS, REFUND_DAYS, STUDIO_PATH, studioPrice, type Currency } from "../features/plans";

const PHOTOS_OF_5_MB = (STUDIO_GB * 1000) / 5;

export const BY_EVENT_OR_MONTH = "Pay per event,\nor by the month.";

export const STUDIO_START = "Start the Studio plan";

export function studioHref(isHost: boolean): string {
  return isHost ? STUDIO_PATH : `/login?next=${STUDIO_PATH}`;
}

export function studioPageText(currency: Currency): string {
  return `Start free. Pay ${eventPrice(currency)} once for one bigger event, or ${studioPrice(currency)} a month for every event you shoot. The price is the same however many guests come, and guests never pay.`;
}

export function studioDescription(currency: Currency): string {
  return `Events of up to ${FREE_PHOTOS} photos are free. For up to ${formatCount(PAID_PHOTOS)}, pay ${eventPrice(currency)} once for the event, or ${studioPrice(currency)} a month for every event you shoot. Guests never pay.`;
}

export const STUDIO_PLAN = `The Studio plan, for every event you shoot. Up to ${formatCount(PAID_PHOTOS)} photos in each and ${STUDIO_GB} GB in all, with every feature. Cancel any time.`;

export const STUDIO_SECTION = {
  title: "Shooting often?",
  text: `The Studio plan covers every event you make. Your first payment comes back in full if you ask within ${REFUND_DAYS} days.`,
  link: "See the Studio plan",
};

export function studioQuestions(currency: Currency): { question: string; answer: string }[] {
  return [
    { question: "What is the Studio plan?", answer: `${studioPrice(currency)} a month for every event you shoot. Each one holds up to ${formatCount(PAID_PHOTOS)} photos, has every paid feature and is kept for ${PAID_KEPT_DAYS} days after its last day. While you have the plan you can keep an event ${EXTENSION_DAYS} days longer, as often as you like. The free events you already have move to it.` },
    { question: `What fits in ${STUDIO_GB} GB?`, answer: `About ${formatCount(PHOTOS_OF_5_MB)} photos of 5 MB. We count the original photos in all your Studio events that haven’t expired. When it’s full, new uploads wait and nothing is deleted. They carry on once you delete an event or one expires. We email you at 80%, and again when it’s full.` },
    { question: "What happens if I cancel?", answer: `The plan runs to the end of the month you’ve paid for. After that your events take no new photos. Each one is deleted ${PAID_KEPT_DAYS} days after its last day, or ${FREE_KEPT_DAYS} days after the plan ends if that is later, and any days you added by extending it are gone. You can buy an event on its own to add photos again.` },
    { question: "What if a monthly payment fails?", answer: `Everything keeps working for ${GRACE_DAYS} days while you update your card. If the payment hasn’t gone through by then, the plan ends.` },
  ];
}

export const ORGANISERS_STUDIO_DESCRIPTION = "One link to your photographer’s photos. Everyone who came takes a selfie and sees the photos they’re in, with no app. Pay for one event, or by the month for all of them.";

export const ORGANISERS_STUDIO_PAYS = "You, one event at a time or by the month.";

export const organisersStudio = (currency: Currency) => ({
  title: "Many events?\nPay by the month.",
  text: `One event costs ${eventPrice(currency)}, however many people come. The Studio plan costs ${studioPrice(currency)} a month and covers every event you create, with up to ${formatCount(PAID_PHOTOS)} photos in each and ${STUDIO_GB} GB in all.`,
  terms: "The plan belongs to one email, so start it with the one you create events with. Cancel any time.",
  link: "See what each one includes",
});

export const REFUND_ANSWER = `Yes, in full, for ${REFUND_DAYS} days after you pay: choose “Refund this event” on its page, and it goes back to free with every photo still there, kept until ${FREE_KEPT_DAYS} days after its last day or the refund, whichever is later. Your first Studio payment comes back in full if you ask within ${REFUND_DAYS} days, once. The plan then ends, and its events are deleted ${FREE_KEPT_DAYS} days after their last day or the refund, whichever is later. Later months aren’t refunded.`;
