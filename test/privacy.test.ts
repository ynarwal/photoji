import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { EXTENSION_DAYS, FREE_KEPT_DAYS, PAID_KEPT_DAYS } from "../src/core/kept-days";

describe("privacy page", () => {
  it("is public and says what is stored, who sees it, and when it is deleted", async () => {
    const res = await exports.default.fetch("https://example.com/privacy");
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain("Last updated");
    for (const phrase of ["event link", "analytics or ad services", "Resend", "90 days", "Deleting sooner"]) {
      expect(page).toContain(phrase);
    }
  });

  it("says what Stripe receives, and how long free and paid events are kept", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toContain("We send Stripe the host’s email address, the size of the event and the price.");
    expect(page).toContain("Never a card number.");
    const words = page.replace(/\s+/g, " ");
    expect(words).toContain(`deleted for good ${FREE_KEPT_DAYS} days after its last day, and a paid event ${PAID_KEPT_DAYS} days after.`);
    expect(words).toContain(`A host can extend a paid event once, by ${EXTENSION_DAYS} days.`);
    expect(words).toContain("Events made or paid for before we shortened these times keep the later date they were given.");
    expect(words).toContain("If the host changes an event’s date, the day it is deleted moves with it, earlier or later.");
  });

  it("says we could work out which photos a guest's phone found", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page.replace(/\s+/g, " ")).toContain("Showing, downloading or sharing the photos it found means asking us for them, so we could work out which ones it found.");
  });

  it("says face search is on for new events, and that a guest still has to take a selfie to use it", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page.replace(/\s+/g, " ")).toContain("It is on for new events unless the host turns it off, and a guest uses it only by taking a selfie.");
  });

  it("says when a guest's email address is stored", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toContain("A guest’s email address, if the host invites them by email or they ask to be emailed about new photos.");
  });

  it("says who gets a booking request and how long it is kept, where the Book form links to", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    const section = page.split('<h2 id="booking">')[1]?.split("<h2")[0]?.replace(/\s+/g, " ");
    for (const words of ["we email them to the photographer", "the company’s current members can read them too", "Other guests never see them.", "we delete our copy with the event", "for two days at most"]) {
      expect(section).toContain(words);
    }
    expect(section, "the name the photographer's own page gives them").toMatch(/^Booking requests<\/h2>/);
    const whatWeStore = page.split("<h2>What we store</h2>")[1]?.split("</ul>")[0];
    expect(whatWeStore).toContain("A guest’s request to book the photographer, if they send one.");
    expect(whatWeStore).toContain("and the photographer’s business name if they add one.");
  });

  it("lists the photos guests add and their thumbnails among what we store", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    const whatWeStore = page.split("<h2>What we store</h2>")[1]?.split("</ul>")[0];
    expect(whatWeStore).toContain("The photos guests upload, and the thumbnails we make from them.");
  });

  it("says the host sees who liked which photos", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    const whatWeStore = page.split("<h2>What we store</h2>")[1]?.split("</ul>")[0];
    expect(whatWeStore).toContain("Likes and comments. The host can see which photos each guest liked.");
  });

  it("warns that an original photo can carry where it was taken", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toContain("when and where it was taken");
    expect(page).toContain("remove the location from the photo before you add it");
  });

  it("says what the phone keeps for Photos I'm in, and when it is deleted", async () => {
    const page = (await (await exports.default.fetch("https://example.com/privacy")).text()).replace(/\s+/g, " ");
    expect(page).toContain("the phone keeps the numbers that describe the guest’s own face and which photos it has checked and found, for that event only");
    expect(page).toContain("It never keeps the selfie. The browser may keep a copy of the locked lists, and the key");
    expect(page).toContain("If the host turns it off, we delete the event’s face data straight away, and the phone deletes what it kept on the next visit.");
  });

  it("says we store face data we cannot read, whose faces are in it, and what that does not protect against", async () => {
    const page = (await (await exports.default.fetch("https://example.com/privacy")).text()).replace(/\s+/g, " ");
    expect(page.split("<h2>What we store</h2>")[1]?.split("</ul>")[0]).toContain("Face data for the photos, locked so that we cannot read it");
    expect(page).toContain("we store face data we cannot read");
    expect(page).toContain("The selfie never leaves your phone");
    expect(page).toContain("including those of people who never use the search");
    expect(page).toContain("Anyone with the full link has the key");
    expect(page).toContain("It would not protect it if we changed this site’s own code to send us the key");
    expect(page).toContain("A photo’s face data is also deleted with the photo, and all of it with the event.");
    expect(page).toContain("Locked lists we deleted can still be recovered from our database’s backups for up to 30 days.");
  });

  it("shows the site wordmark in its header, before the title", async () => {
    const page = await (await exports.default.fetch("https://example.com/privacy")).text();
    expect(page).toMatch(/<header class="band on-yellow"><div class="brand"><a class="wordmark" href="\/">.*?<\/a><nav aria-label="Site">(?:(?!<h1>)[^])*<h1>Privacy<\/h1><\/header>/);
  });

  it("is linked from the landing footer", async () => {
    const page = await (await exports.default.fetch("https://example.com/")).text();
    expect(page).toContain('<a href="/privacy">Privacy</a>');
  });
});
