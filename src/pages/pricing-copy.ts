import { TRY_OUT_PHOTOS } from "../core/event-start";
import { EXTENSION_DAYS, FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../core/kept-days";
import { APP_NAME, formatCount } from "../core/html";
import { STUDIO_REFUND, studioQuestions } from "./studio-copy";
import { eventPrice, FREE_EVENTS, FREE_PHOTOS, PACK_RANGE, PAID_PHOTOS, REFUND_DAYS, type Currency } from "../features/plans";

export const PRICING_TITLE = "One event.\nOne price.";

export const PRICING_PAGE_TEXT = `One price for each event, however many guests come. Start free and pay when you need to, with a full refund if you ask within ${REFUND_DAYS} days. No subscription, and guests never pay.`;

export const PRICING_INCLUDES_TITLE = "Free or paid, here’s what you get";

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

export const QUESTIONS_TITLE = "Answers before you ask";

export function pricingQuestions(currency: Currency, isStudioSold = false): { question: string; answer: string }[] {
  const andStudio = (words: string) => (isStudioSold ? ` ${words}` : "");
  const packRefund = `A pack is refunded in full within ${REFUND_DAYS} days if none of its events have been used.`;
  return [
    ...(isStudioSold ? studioQuestions(currency) : []),
    { question: "Is it really free?", answer: `For up to ${FREE_PHOTOS} photos, yes, and you can have ${FREE_EVENTS} free events at a time. A bigger event costs ${eventPrice(currency)} once, for up to ${formatCount(PAID_PHOTOS)} photos, and guests never pay.` },
    { question: "Do guests change the price?", answer: "No. Any number of people can look, download and add photos, and the price stays the same." },
    { question: "Can I set it up early?", answer: `Yes, up to two years ahead. An event holds up to ${TRY_OUT_PHOTOS} photos until the day before its date, and moving the date to today opens it straight away. Once it holds more than ${TRY_OUT_PHOTOS}, a new date no longer changes the day it’s deleted.` },
    { question: "Is there a limit on uploads?", answer: `A free event has room for ${FREE_PHOTOS} photos and a paid one for ${formatCount(PAID_PHOTOS)}, each up to 25 MB, and any event holds ${TRY_OUT_PHOTOS} until the day before its date. One guest can add up to 500 an hour. When a free event is full, the rest of your photos wait, and carry on once you upgrade.${andStudio(`A Studio event has room for ${formatCount(PAID_PHOTOS)} too.`)}` },
    { question: "How long are photos kept?", answer: `A free event and its photos are deleted ${FREE_KEPT_DAYS} days after its last day, and a paid event after ${PAID_KEPT_DAYS} days. The host gets warning emails first, with a link to download every photo as a zip, and can extend a paid event once by ${EXTENSION_DAYS} days.${andStudio("A Studio event can be extended as often as you like while you have the plan.")}` },
    { question: "Can I get a refund?", answer: `Yes, in full, for ${REFUND_DAYS} days after you pay: choose “Refund this event” on its page, and it goes back to free with every photo still there, kept until ${FREE_KEPT_DAYS} days after its last day or the refund, whichever is later. ${isStudioSold ? STUDIO_REFUND : packRefund}` },
  ];
}

export const PRICING_CLOSING_TITLE = "Start with one event.";
