import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const read = async (path: string) => {
  const response = await exports.default.fetch(`https://example.com${path}`);
  expect(response.status, path).toBe(200);
  return response.text();
};
const wordsOf = (page: string) => page.replace(/<(style|script)\b.*?<\/\1>/gs, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const landing = async () => wordsOf(await read("/"));

function listUnder(page: string, heading: string): string[] {
  const start = page.indexOf(`<h3>${heading}</h3>`);
  expect(start, heading).toBeGreaterThan(0);
  const list = page.slice(start, page.indexOf("</ul>", start));
  return [...list.matchAll(/<li>(.*?)<\/li>/g)].map(([, item = ""]) => item.replace("</b> ", ": ").replace(/<[^>]*>/g, ""));
}

async function pricingLists(): Promise<{ free: string[]; paid: string[] }> {
  const page = await read("/pricing");
  return { free: listUnder(page, "Every event, free or paid"), paid: listUnder(page, "Paid events also get") };
}

describe("what the home page promises", () => {
  it("never says a guest gets every photo they are in, since the search can miss one", async () => {
    const words = await landing();
    expect(words).toContain("take a selfie and see the photos they’re in");
    expect(words).not.toMatch(/(every|all( of)?( the)?) (photos?|picture|shot)s? (of (them|you)|they’re in|you’re in)|never miss|100%|guarantee|always finds/i);
  });

  it("says the selfie stays on the phone and what we store is locked, as the privacy page does", async () => {
    const [home, privacy] = [await landing(), wordsOf(await read("/privacy"))];
    expect(home).toContain("Their selfie never leaves their phone.");
    expect(home).toContain("The matching happens on the guest’s own phone. What we store about faces is locked with a key we never receive, so we can’t read it.");
    expect(privacy).toContain("The selfie never leaves your phone, and the matching happens there.");
    expect(privacy).toContain("browsers never send that part to us");
  });

  it("says where the photographer's brand shows, which is on every plan", async () => {
    const words = await landing();
    expect(words).toContain("Your name, logo and colour are on the gallery, the cards and the emails guests get.");
    expect(words).toContain("A button to book you sits above the photos");
    expect(words).toContain("Selfie search and your brand included.");
    expect((await pricingLists()).free).toContain("A button to book the photographer");
  });

  it("marks its numbers as an example, and has no customers, reviews or comparisons", async () => {
    const words = await landing();
    expect(words).toContain("An example: 40 frames from one wedding.");
    expect(words).toContain("Three phones, as an example.");
    expect(words).not.toMatch(/trusted by|loved by|customers|testimonial|review|rating|photographers (use|trust|love)|samaro|better than|unlike|faster than|\b\d+x\b/i);
  });

  it("sells nothing that isn't on sale", async () => {
    expect(await landing()).not.toMatch(/studio plan|monthly|per month|\/month|subscription|\bpacks?\b|video/i);
  });
});

describe("our pages and the plans", () => {
  it("never says there is nothing to pay or no cap on guests", async () => {
    const page = (await landing()).toLowerCase();
    expect(page).not.toContain("nothing to pay");
    expect(page).not.toContain("no cap on guests");
    expect(page).not.toContain("photos or guests");
    expect(page).toContain("up to 5,000 photos");
  });

  it("never says photos are unlimited on any public page, its search description or its link preview", async () => {
    for (const path of ["/", "/pricing", "/organisers", "/feedback", "/privacy", "/terms", "/demo", "/login"]) {
      expect(await read(path), path).not.toMatch(/\bno (cap|limit|maximum|(photo|shot|upload) limits?)\b|unlimited|limitless|without (a )?limits?|as many (photos|pictures)/i);
    }
  });

  it("answers the refund question on the pricing page with what the terms promise", async () => {
    const terms = await read("/terms");
    expect(terms).toContain("Within 14 days of paying for an event, choose “Refund this event” on its page, or email us, and you get everything you paid back.");
    expect(terms).toContain("The event goes back to the free plan and is kept like a free event: it and its photos are deleted 30 days after its last day, or 30 days after the refund if that is later, and never later than the date it already had. We email you the date. The refund itself deletes no photo, and new ones can be added once the event holds fewer than 200.");
    expect(terms).toContain("A pack of events can be refunded in full within 14 days of paying, as long as none of its events have been");
    expect(await read("/pricing")).toContain(
      "<h3>Can I get a refund?</h3><p>Yes, in full, for 14 days after you pay: choose “Refund this event” on its page, and it goes back to free with every photo still there, kept until 30 days after its last day or the refund, whichever is later. A pack is refunded in full within 14 days if none of its events have been used.</p>",
    );
  });

  it("says how many free events a host can have, and how long a refunded one is kept", async () => {
    expect(await read("/pricing")).toContain("For up to 200 photos, yes, and you can have 5 free events at a time.");
    expect(wordsOf(await read("/terms"))).toContain("An event is free for up to 200 photos. You can have 5 free events at a time.");
    expect(wordsOf(await read("/privacy"))).toContain("A refunded event is kept like a free one, or for 30 days after the refund if that is later, but never longer than before.");
  });

  it("says what an event holds before its date, and what a new date changes", async () => {
    const [pricing, terms] = [await read("/pricing"), wordsOf(await read("/terms"))];
    expect(pricing).toContain("<h3>Can I set it up early?</h3><p>Yes, up to two years ahead. An event holds up to 10 photos until the day before its date, and moving the date to today opens it straight away. Once it holds more than 10, a new date no longer changes the day it’s deleted.</p>");
    expect(pricing).toContain("A free event has room for 200 photos and a paid one for 5,000, each up to 25 MB, and any event holds 10 until the day before its date.");
    expect(terms).toContain("Until the day before it starts, an event holds up to 10 photos, on either plan. Once it holds more, changing its date no longer changes the day it is deleted.");
  });

  it("mentions the 30-day keep for free events and the 90-day keep for paid ones", async () => {
    for (const path of ["/", "/pricing"]) expect(wordsOf(await read(path)), path).toMatch(/Up to 200 photos, kept for 30 days after the event\..*Up to 5,000 photos, kept for 90 days after the event/);
    const { free, paid } = await pricingLists();
    expect(free).toContain("Kept for at least 30 days");
    expect(paid).toContain("Kept for 90 days: Three times as long as a free event.");
    expect(await read("/pricing")).toContain("a paid event after 90 days");
  });

  it("lists the slideshow, reveal and host controls as part of paid events only", async () => {
    const { free, paid } = await pricingLists();
    const paidFeatures = [
      "Slideshow: Put new photos on a big screen as they arrive.",
      "Private: Add a password, or let in only the people you invite.",
      "You see it first: Approve photos yourself, or have AI check them.",
      "Surprise reveal: Pick when guests see each other’s photos.",
    ];
    for (const feature of paidFeatures) expect(paid).toContain(feature);
    expect(free.join(" ")).not.toMatch(/slideshow|video|clip|password|invite|approve|AI|reveal/i);
  });

  it("calls paying for more photos an upgrade, as the app does", async () => {
    expect(await read("/pricing")).toContain("When a free event is full, the rest of your photos wait, and carry on once you upgrade.");
  });

  it("says guests need no app and no account", async () => {
    expect(await landing()).toContain("Guests need no app and no account.");
  });
});
