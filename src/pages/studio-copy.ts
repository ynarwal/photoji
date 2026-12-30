import { TRY_OUT_PHOTOS } from "../core/event-start";
import { EXTENSION_DAYS, FREE_KEPT_DAYS, KEPT_AFTER_PLAN, PAID_KEPT_DAYS } from "../core/kept-days";
import { formatCount } from "../core/html";
import { STUDIO_GB } from "../core/studio-room";
import { STUDIO_PATH } from "../core/studio-sale";
import { FREE_EVENTS, FREE_PHOTOS, GRACE_DAYS, PAID_PHOTOS, REFUND_DAYS, studioPrice, type Currency } from "../features/plans";

export type PriceAnswers = { free: string; uploads: string; kept: string; refund: string };

const PHOTOS_OF_5_MB = (STUDIO_GB * 1000) / 5;

export const ONE_PLAN_TITLE = "Every event.\nOne price.";

export const STUDIO_START = "Start the plan";

export function studioHref(isHost: boolean): string {
  return isHost ? STUDIO_PATH : `/login?next=${STUDIO_PATH}`;
}

export function studioPageText(currency: Currency): string {
  return `Start free. When you need more room, ${studioPrice(currency)} a month covers every event you shoot. The price is the same however many guests come, and guests never pay.`;
}

export function studioDescription(currency: Currency): string {
  return `Events of up to ${FREE_PHOTOS} photos are free. For up to ${formatCount(PAID_PHOTOS)} in each, pay ${studioPrice(currency)} a month for every event you shoot. Cancel any time. Guests never pay.`;
}

export const STUDIO_PLAN = `Every event you shoot, with up to ${formatCount(PAID_PHOTOS)} photos in each, kept for ${PAID_KEPT_DAYS} days after the event. Every feature, and ${STUDIO_GB} GB in all. Cancel any time.`;

export const STUDIO_SECTION = {
  title: "Try it for a month.",
  text: `Cancel any time, and the plan runs to the end of the month you’ve paid for. Changed your mind? Your first payment comes back in full if you ask within ${REFUND_DAYS} days.`,
  link: "See the plan",
};

export const STUDIO_INCLUDES = {
  title: "Free or on the plan, here’s what you get",
  everyEvent: "Every event, free or on the plan",
  onThePlan: "With the plan you also get",
};

export function studioQuestions(currency: Currency): { question: string; answer: string }[] {
  return [
    { question: `What do I get for ${studioPrice(currency)} a month?`, answer: `Every event you shoot. Each one holds up to ${formatCount(PAID_PHOTOS)} photos, has every feature and is kept for ${PAID_KEPT_DAYS} days after its last day. While you have the plan you can keep an event ${EXTENSION_DAYS} days longer, as often as you like. The free events you already have move to it.` },
    { question: `What fits in ${STUDIO_GB} GB?`, answer: `About ${formatCount(PHOTOS_OF_5_MB)} photos of 5 MB. We count the original photos in all your events on the plan that haven’t expired. When it’s full, new uploads wait and nothing is deleted. They carry on once you delete an event or one expires. We email you at 80%, and again when it’s full.` },
    { question: "What happens if I cancel?", answer: `The plan runs to the end of the month you’ve paid for. After that your events take no new photos. Each one is deleted ${KEPT_AFTER_PLAN}, and any days you added by extending it are gone. Start the plan again, and your events take photos again.` },
    { question: "What if a monthly payment fails?", answer: `Everything keeps working for ${GRACE_DAYS} days while you update your card. If the payment hasn’t gone through by then, the plan ends.` },
  ];
}

export function studioAnswers(currency: Currency): PriceAnswers {
  return {
    free: `For up to ${FREE_PHOTOS} photos, yes, and you can have ${FREE_EVENTS} free events at a time. For bigger events, or more of them, the plan is ${studioPrice(currency)} a month, and guests never pay.`,
    uploads: `A free event has room for ${FREE_PHOTOS} photos and one on the plan for ${formatCount(PAID_PHOTOS)}, each up to 25 MB, and any event holds ${TRY_OUT_PHOTOS} until the day before its date. One guest can add up to 500 an hour. When a free event is full, the rest of your photos wait, and carry on once you start the plan.`,
    kept: `A free event and its photos are deleted ${FREE_KEPT_DAYS} days after its last day, and one on the plan after ${PAID_KEPT_DAYS} days. The host gets warning emails first, with a link to download every photo as a zip.`,
    refund: `Yes. Your first payment comes back in full if you ask within ${REFUND_DAYS} days, once. The plan then ends, and each of its events is deleted ${FREE_KEPT_DAYS} days after its last day, or ${FREE_KEPT_DAYS} days after the refund if that is later, but never more than ${PAID_KEPT_DAYS} days after it. Later months aren’t refunded.`,
  };
}

export const ORGANISERS_STUDIO_DESCRIPTION = "One link to your photographer’s photos. Everyone who came takes a selfie and sees the photos they’re in, with no app. Start free, or pay by the month for every event.";

export const ORGANISERS_STUDIO_PAYS = "You, one price a month for every event you create.";

export const organisersStudio = (currency: Currency) => ({
  title: "Every event,\none price a month.",
  text: `The plan costs ${studioPrice(currency)} a month, however many people come. It covers every event you create, with up to ${formatCount(PAID_PHOTOS)} photos in each and ${STUDIO_GB} GB in all.`,
  terms: "The plan belongs to one email, so start it with the one you create events with. Cancel any time.",
  link: "See what you get",
});
