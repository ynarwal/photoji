import { TRY_OUT_PHOTOS } from "../core/event-start";
import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../core/kept-days";
import { APP_NAME, formatCount } from "../core/html";
import { eventPrice, FREE_PHOTOS, PACK_RANGE, PAID_PHOTOS, type Currency } from "../features/plans";
import { PRICING_TEXT, REFUND_QUESTION, UPLOADS_QUESTION } from "./landing-copy";

export const PRICING_PAGE_TEXT = `${PRICING_TEXT} Guests never pay.`;

export const PRICING_START = ["Every event starts free.", "You pay when you need to."];

export const PRICING_INCLUDES_TITLE = "Free or paid,\nhere’s what you get";

export const PRICING_EVERY_EVENT = {
  title: "Every event, free or paid",
  features: ["Uploads, likes and comments", "Albums", "Finding the photos you’re in with a selfie, which stays on your phone", "A button to book the photographer", "Every photo in full size, or all of them in one zip", `Kept for at least ${FREE_KEPT_DAYS} days`],
};

export const PRICING_PAID_EVENTS = {
  title: "Paid events also get",
  features: [
    { name: "Slideshow", text: "Put new photos on a big screen as they arrive." },
    { name: "You see it first", text: "Approve photos yourself, or have AI check them." },
    { name: "Private", text: "Add a password, or let in only the people you invite." },
    { name: "Surprise reveal", text: "Pick when guests see each other’s photos." },
    { name: `Kept for ${PAID_KEPT_DAYS} days`, text: "Three times as long as a free event." },
  ],
};

export const PRICING_NOTES = [
  { question: "More photos than you planned?", answer: "The page tells you when a free event runs out of room. Upgrade, and the rest of your photos carry on by themselves." },
  { question: "Do guests change the price?", answer: "No. Any number of people can look, download and add photos, and the price stays the same." },
  { question: "Planning ahead?", answer: `Make the event up to two years ahead, and try it out with up to ${TRY_OUT_PHOTOS} photos. The rest go in from the day before it starts. The days it’s kept only start after its last day, on either plan.` },
];

export const PRICING_PACK = {
  title: "Running several events?",
  discount: `${PACK_RANGE.leastOff}% to ${PACK_RANGE.mostOff}% off`,
  from: `from ${PACK_RANGE.fewest} events`,
  text: "Pick how many events. The more you buy, the less each one costs. Pay once, and they never expire.",
  link: "See event packs",
};

export const PRICING_PAGE_TITLE = `Pricing: ${APP_NAME}`;

export function pricingDescription(currency: Currency): string {
  return `Events of up to ${FREE_PHOTOS} photos are free. For up to ${formatCount(PAID_PHOTOS)}, pay ${eventPrice(currency)} once for the event, however many guests come. No subscription, and guests never pay or install anything.`;
}

export const PRICING_QUESTIONS = ["Is it really free?", REFUND_QUESTION, "How long are photos kept?", UPLOADS_QUESTION];
