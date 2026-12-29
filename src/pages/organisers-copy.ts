import { APP_NAME, formatCount } from "../core/html";
import { FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../core/kept-days";
import { FREE_PHOTOS, PACK_RANGE, PAID_PHOTOS, REFUND_DAYS } from "../features/plans";

export const ORGANISERS_PAGE_TITLE = `For conferences, venues and event companies: ${APP_NAME}`;
export const ORGANISERS_DESCRIPTION = `One link to your photographer’s photos. Everyone who came takes a selfie and sees the photos they’re in, with no app. Buy ${PACK_RANGE.fewest} or more events at once and save ${PACK_RANGE.leastOff}% to ${PACK_RANGE.mostOff}%.`;

export const TOP = {
  title: "“Where are my photos?”\nSend everyone one\u00a0link.",
  pitch: "For conferences, venues and event companies that hire a photographer. Everyone who came takes a selfie, and their phone shows them the photos they’re in. No app, no account, and nobody sorting photos by hand.",
  picture: "An example: five phones held up to one crowd. Each has found a different person, and says: There you are.",
  example: "An example. The search can miss a photo, so everyone can browse the whole gallery too.",
};

export const PHOTOGRAPHER = {
  title: "Keep the photographer\nyou have.",
  text: "They shoot and edit as they always do. Then the finished folder goes in, once. Settle one thing before the day: who creates the event. That person adds the photos and holds the settings.",
  ways: [
    {
      title: "You create it",
      answers: [
        { who: "Adds the photos", answer: "You. Your photographer sends you the files, and you drop in the folder." },
        { who: "Sends the link", answer: "You. Email it round, or print its code on cards, table tents and a welcome sign." },
        { who: "Holds the settings", answer: "You. The password, face search and deleting photos are all in your hands." },
        { who: "Pays", answer: "You, one event at a time or from a pack." },
      ],
    },
    {
      title: "Your photographer creates it",
      answers: [
        { who: "Adds the photos", answer: "They do, straight from their own computer." },
        { who: "Sends the link", answer: "Still you, once they’ve given you the link and the code." },
        { who: "Holds the settings", answer: "Only they do. Agree them before the photos go in." },
        { who: "Pays", answer: "They do." },
      ],
    },
  ],
  both: "An event has one sign-in, so the two of you can’t both run it.",
  bothLink: "Need that? See company sites",
  guests: "Want other people’s photos as well? Whoever creates the event can switch on “Let guests add photos”. It’s off until they do.",
};

export const PRIVACY = {
  title: "They’ll ask you about privacy.\nHere are the answers.",
  text: "If your photographer created the event, these settings are theirs to change, so ask them.",
  answers: [
    {
      question: "“Who can see the photos?”",
      answer: "Anyone with the link. On a paid event you can add a password, or let in only the people you invite, up to 500. Whoever gets in can browse all the photos, not just their own.",
    },
    { question: "“What happens to my selfie?”", answer: "It never leaves their phone. The matching happens there too, so neither you nor we ever get it." },
    {
      question: "“I didn’t take one. Do you have my face?”",
      answer: "As numbers we can’t read, while face search is on. Your browser measures every face as the photos go in, including people who never take a selfie, and locks the numbers with a key we never receive. The key is part of the event’s link.",
    },
    {
      question: "“Can you turn that off?”",
      answer: "Yes, for the whole event, at any time. The face data is deleted straight away, though locked copies stay in our backups for up to 30 days. Turn it off before the photos go in, and none is made.",
    },
    { question: "“Please take that one down.”", answer: "Delete it, and it’s gone from the gallery. If the link has reached the wrong people, replace it, and the old link and code stop working." },
    { question: "“How long will they be online?”", answer: `A paid event and its photos are deleted for good ${PAID_KEPT_DAYS} days after its last day, and a free one after ${FREE_KEPT_DAYS}. You can delete it sooner.` },
  ],
  link: "What we store, and what we can’t see",
};

export const PERMISSION = {
  title: "Asking permission\nis your part.",
  text: "We can’t do it for you. Face search measures faces as the photos go in, so ask before then. Ask people if they’re happy to be in the photos, and happy for face search to look at them. If there are children in the photos, ask their parents.",
  unsure: "Not sure about face search? Turn it off before the photos go in. People can still browse the gallery.",
};

export const COMPANY = {
  title: "Put your name on it.",
  text: "Set your name, logo and colour once. They’re on the gallery, the printed cards and the emails guests get, for every event you create. If your photographer creates the event, the name on it is theirs to set.",
  legend: "Try a look",
  picture: "An example of a gallery, with the organiser’s name at the top and a button in their colour to take a selfie.",
  site: {
    title: "More than one of you?",
    text: "On a company site, everyone on your list can manage every event, add photos and change settings. That goes for a photographer you add too. Once an event is paid for, it wears your company’s colours and fonts.",
    terms: "We set it up for you. Events cost the same. Packs don’t include this.",
    link: "Ask about a company site",
    subject: "A company site for us",
  },
};

export const buyPack = (onePrice: string) => ({
  title: "Buy more events,\npay less for each",
  text: `One event costs ${onePrice}, however many people come. Buy a few together and each one costs less. Each has room for ${formatCount(PAID_PHOTOS)} photos and every paid feature, and is kept for ${PAID_KEPT_DAYS} days after its last day.`,
  link: "See what a paid event includes",
  terms: `Pay once, on Stripe. Unused events never expire. Changed your mind? Get a full refund within ${REFUND_DAYS} days if you haven’t used any. A pack belongs to the email that buys it, so buy it from the one you create events with.`,
});

export const START = {
  title: "Try it on a small one.",
  text: `An event of up to ${FREE_PHOTOS} photos is free and kept for ${FREE_KEPT_DAYS} days, with face search included. Give it today’s date, and you can add photos straight away. Passwords and invites come with a paid event.`,
  link: "Ask us a question",
  subject: "A question about our event",
};
