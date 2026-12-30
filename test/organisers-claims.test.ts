import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { hashToken } from "../src/core/host-session";
import inviteRoutes from "../src/features/invites/routes.ts?raw";
import { imageOfSize } from "./fake-images";
import { visit } from "./studio-stripe";

const ORIGIN = "https://example.com";
const read = async (path: string, cookie = "") => {
  const response = await exports.default.fetch(`${ORIGIN}${path}`, { headers: { cookie } });
  expect(response.status, path).toBe(200);
  return response.text();
};
const wordsOf = (page: string) => page.replace(/<(style|script)\b.*?<\/\1>/gs, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const organisers = async () => wordsOf(await read("/organisers"));
const privacy = async () => wordsOf(await read("/privacy"));

async function signIn(email: string): Promise<string> {
  const session = `session-of-${email}`;
  await env.DB.prepare("INSERT OR REPLACE INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await hashToken(session), email, Date.now() + 60_000).run();
  return `session=${session}`;
}

const post = (path: string, cookie: string, fields: Record<string, string>) =>
  exports.default.fetch(`${ORIGIN}${path}`, { method: "POST", headers: { cookie }, body: new URLSearchParams(fields), redirect: "manual" });

type NewEvent = { id: number; share_token: string; faces_enabled: number };

async function createEvent(cookie: string, fields: Record<string, string> = {}): Promise<NewEvent> {
  const today = new Date().toISOString().slice(0, 10);
  expect((await post("/host", cookie, { name: "Spring conference", date: today, ...fields })).status).toBe(303);
  return (await env.DB.prepare("SELECT id, share_token, faces_enabled FROM events ORDER BY id DESC LIMIT 1").first<NewEvent>())!;
}

let sizes = 0;
async function upload(token: string, cookie: string): Promise<number> {
  const body = new FormData();
  body.append("original", new File([imageOfSize("image/jpeg", 40 + ++sizes)], "a.jpg", { type: "image/jpeg" }));
  body.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return (await exports.default.fetch(`${ORIGIN}/e/${token}/photos`, { method: "POST", body, headers: { cookie } })).status;
}

const hostPageStatus = async (id: number, cookie: string) => (await exports.default.fetch(`${ORIGIN}/host/events/${id}`, { headers: { cookie }, redirect: "manual" })).status;

let organiser = "";
let photographer = "";

beforeEach(async () => {
  await env.DB.batch(["face_records", "photos", "site_members", "events", "sites", "sessions"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)));
  organiser = await signIn("organiser@example.com");
  photographer = await signIn("photographer@example.com");
});

describe("what the organisers page promises the people who came", () => {
  it("never says anyone gets every photo they are in, and says the search can miss one", async () => {
    const words = await organisers();
    expect(words).toContain("takes a selfie, and their phone shows them the photos they’re in");
    expect(words).toContain("The search can miss a photo, so everyone can browse the whole gallery too.");
    expect(words).not.toMatch(/(every|all( of)?( the)?) (photos?|picture|shot)s? (of (them|you)|they’re in|you’re in)|never miss|100%|guarantee|always finds/i);
  });

  it("marks its picture as an example, and has no customers, results, reviews or comparisons", async () => {
    const words = await organisers();
    expect(words).toContain("An example. The search can miss a photo");
    expect(words).toContain("An example of a gallery");
    expect(words).not.toMatch(/trusted by|loved by|customers|testimonial|review|rating|organisers (use|trust|love)|samaro|better than|unlike|faster than|\b\d+x\b|studio plan|monthly|per month|subscription|video/i);
  });
});

describe("who does what", () => {
  it("says only the event's creator adds photos and holds the settings, as a new event works", async () => {
    const words = await organisers();
    expect(words).toContain("That person adds the photos and holds the settings.");
    expect(words).toContain("An event has one sign-in, so the two of you can’t both run it.");
    const event = await createEvent(organiser);
    expect(await upload(event.share_token, organiser)).toBe(201);
    expect(await upload(event.share_token, `${photographer}; guest_name=Pat`)).toBe(403);
    expect(await hostPageStatus(event.id, organiser)).toBe(200);
    expect(await hostPageStatus(event.id, photographer)).toBe(404);
  });

  it("still lets everyone in a company manage and add photos to its events, which the page doesn't offer", async () => {
    const site = (await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('Acme', 0) RETURNING id").first<{ id: number }>())!;
    for (const email of ["organiser@example.com", "photographer@example.com"]) {
      await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 0)").bind(site.id, email).run();
    }
    const event = await createEvent(organiser, { site: String(site.id) });
    const stranger = await signIn("stranger@example.com");
    expect(await hostPageStatus(event.id, photographer)).toBe(200);
    expect(await hostPageStatus(event.id, stranger)).toBe(404);
    expect(await upload(event.share_token, photographer)).toBe(201);
    expect(await upload(event.share_token, `${stranger}; guest_name=Pat`)).not.toBe(201);
  });

  it("mentions guests adding photos once, as a switch that starts off", async () => {
    const words = await organisers();
    expect(words.match(/guests add/gi)).toHaveLength(1);
    expect(words).toContain("Whoever creates the event can switch on “Let guests add photos”. It’s off until they do.");
    expect(await read("/host/new", organiser)).toContain("<span>Let guests add photos</span>");
  });
});

describe("the privacy answers", () => {
  it("say the selfie stays on the phone and we can't read what we store, as the privacy page does", async () => {
    const [words, policy] = [await organisers(), await privacy()];
    expect(words).toContain("It never leaves their phone. The matching happens there too");
    expect(policy).toContain("The selfie never leaves your phone, and the matching happens there.");
    expect(words).toContain("Your browser measures every face as the photos go in, including people who never take a selfie, and locks the numbers with a key we never receive.");
    expect(policy).toContain("the host’s browser looks for faces in every photo in the event, including those of people who never use the search.");
    expect(words).toContain("The key is part of the event’s link.");
    expect(policy).toContain("The key is part of the event’s full link");
  });

  it("say whoever creates the event can turn face search off, which deletes the face data and stops more", async () => {
    const [words, policy] = [await organisers(), await privacy()];
    expect(words).toContain("The face data is deleted straight away, though locked copies stay in our backups for up to 30 days. Turn it off before the photos go in, and none is made.");
    expect(policy).toContain("If the host turns it off, we delete the event’s face data straight away");
    expect(policy).toContain("can still be recovered from our database’s backups for up to 30 days");

    const event = await createEvent(organiser);
    expect(event.faces_enabled).toBe(1);
    const photo = "77777777-0000-0000-0000-000000000001";
    await env.DB.prepare("INSERT INTO photos (id, event_id, guest_name, content_type, created_at) VALUES (?, ?, 'Host', 'image/jpeg', 1)").bind(photo, event.id).run();
    await env.DB.prepare("INSERT INTO face_records (photo_id, event_id, record) VALUES (?, ?, 'locked')").bind(photo, event.id).run();
    const records = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM face_records").first<{ n: number }>())!.n;
    await post(`/host/events/${event.id}/faces`, photographer, {});
    expect(await records()).toBe(1);
    expect((await post(`/host/events/${event.id}/faces`, organiser, {})).status).toBe(303);
    expect(await records()).toBe(0);
    const waiting = await exports.default.fetch(`${ORIGIN}/host/events/${event.id}/face-records`, { headers: { cookie: organiser } });
    expect(waiting.status).toBe(404);
  });

  it("say whoever gets in can browse everyone's photos, as the gallery offers", async () => {
    const words = await organisers();
    expect(words).toContain("Anyone with the link.");
    expect(words).toContain("Whoever gets in can browse all the photos, not just their own.");
    const event = await createEvent(organiser);
    expect(await upload(event.share_token, organiser)).toBe(201);
    const gallery = await read(`/e/${event.share_token}`);
    expect(gallery).toContain("Browse the gallery");
    expect(gallery.match(/class="open"/g)).toHaveLength(1);
  });

  it("say a password and invites need a paid event, and how many people can be invited", async () => {
    expect(await organisers()).toContain("On a paid event you can add a password, or let in only the people you invite, up to 500.");
    expect(inviteRoutes).toContain("const INVITES_MAX = 500;");
    const event = await createEvent(organiser);
    expect((await post(`/host/events/${event.id}/password`, organiser, { protect: "1", password: "a long password" })).status).toBe(403);
    expect((await post(`/host/events/${event.id}/invite-only`, organiser, { invite_only: "1" })).status).toBe(403);
  });

  it("say when photos are deleted, as the privacy page does", async () => {
    expect(await organisers()).toContain("A paid event and its photos are deleted for good 90 days after its last day, and a free one after 30. You can delete it sooner.");
    expect(await privacy()).toContain("A free event and its photos are deleted for good 30 days after its last day, and a paid event 90 days after.");
  });
});

describe("trying it on a small event", () => {
  it("says what a free event holds and that today's date opens it, as the pricing page does", async () => {
    expect(await organisers()).toContain("An event of up to 200 photos is free and kept for 30 days, with face search included. Give it today’s date, and you can add photos straight away.");
    expect(wordsOf(await read("/pricing"))).toContain("moving the date to today opens it straight away");
  });
});

describe("company sites, while nobody can be given one", () => {
  it.each([["packs are sold", null], ["the plan is on sale", "on"]])("are offered on none of our public pages, their search descriptions or their links, while %s", async (_, flag) => {
    const listed = [...(await read("/sitemap.xml")).matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url = ""]) => new URL(url).pathname);
    expect(listed).toEqual(expect.arrayContaining(["/", "/pricing", "/organisers", "/terms", "/privacy", "/feedback", "/demo"]));
    for (const path of [...listed, "/login", "/login?next=/host/new"]) {
      const answer = await visit(path, null, { flag });
      expect(answer.status, path).toBe(200);
      const page = (await answer.text()).replace(/<(style|script)\b.*?<\/\1>/gs, " ");
      expect(decodeURIComponent(page.replace(/%(?![0-9a-f]{2})/gi, "")), path).not.toMatch(
        /company[ -](site|version|plan|account|look|theme)|your (company|team|organisation)(’s)?\b|web address|own (address|domain)|custom domain|white.?label|set (it|one|this) up for you|more than one of you/i,
      );
    }
  });
});

describe("while the plan is on sale in place of single events and packs", () => {
  const PRICES = [["US", "$9"], ["GB", "£7"], ["DE", "€8"], ["AU", "A$14"]] as const;
  const PACK_DESCRIPTION = "One link to your photographer’s photos. Everyone who came takes a selfie and sees the photos they’re in, with no app. Buy 3 or more events at once and save 30% to 50%.";
  const STUDIO_DESCRIPTION = "One link to your photographer’s photos. Everyone who came takes a selfie and sees the photos they’re in, with no app. Start free, or pay by the month for every event.";
  const pageIn = async (country: string, flag: string | null, email: string | null = null) => (await visit("/organisers", email, { flag, country })).text();
  const sectionOf = (page: string, name: string) => {
    const start = page.indexOf(`<section class="${name} `);
    expect(start, name).toBeGreaterThan(0);
    return page.slice(start, page.indexOf("</section>", start) + "</section>".length);
  };

  it("changes the search description, the section that sold packs and the words about paying, and nothing else", async () => {
    for (const [country] of PRICES) {
      for (const email of [null, "organiser@example.com"]) {
        const [off, on] = [await pageIn(country, null, email), await pageIn(country, "on", email)];
        expect(off.split(PACK_DESCRIPTION)).toHaveLength(4);
        expect(on.split(STUDIO_DESCRIPTION)).toHaveLength(4);
        const putBack = on
          .replaceAll(STUDIO_DESCRIPTION, PACK_DESCRIPTION)
          .replace("<dd>You, one price a month for every event you create.</dd>", "<dd>You, one event at a time or from a pack.</dd>")
          .replace("With the plan you can add a password", "On a paid event you can add a password")
          .replace("An event on the plan and its photos", "A paid event and its photos")
          .replace("Passwords and invites come with the plan.", "Passwords and invites come with a paid event.")
          .replace(sectionOf(on, "by-month"), () => sectionOf(off, "packs"));
        expect(putBack, `${country} ${email}`).toBe(off);
      }
    }
  });

  it.each(PRICES)("says in %s that every event costs %s a month in all, what the plan holds, and links to the pricing page", async (country, amount) => {
    const section = sectionOf(await pageIn(country, "on"), "by-month");
    expect(wordsOf(section).trim()).toBe(
      `Every event, one price a month. The plan costs ${amount} a month, however many people come. It covers every event you create, with up to 5,000 photos in each and 100 GB in all. The plan belongs to one email, so start it with the one you create events with. Cancel any time. See what you get`,
    );
    expect([...section.matchAll(/href="([^"]*)"/g)].map(([, href]) => href)).toEqual(["/pricing"]);
  });

  it("offers no packs and no savings anywhere on the page or in its description", async () => {
    const page = (await pageIn("US", "on")).replace(/<(style|script)\b.*?<\/\1>/gs, " ");
    expect(page).not.toMatch(/\bpacks?\b|prepaid|\bsave\b|\d% off|buy more/i);
  });
});

describe("what the page leaves to the reader and to us", () => {
  it("says asking permission is the organiser's part, and claims nothing about the law", async () => {
    const words = await organisers();
    expect(words).toContain("Asking permission is your part.");
    expect(words).toContain("If there are children in the photos, ask their parents.");
    expect(words).toContain("Face search measures faces as the photos go in, so ask before then.");
    expect(words).toContain("Agree them before the photos go in.");
    expect(words).not.toMatch(/gdpr|ccpa|coppa|ferpa|bipa|complian|complies|certified|legal|lawful|safe for|child-safe/i);
  });

  it("doesn't pitch to schools or sports clubs", async () => {
    expect(await read("/organisers")).not.toMatch(/school|pupil|student|sports club/i);
  });

  it("doesn't promise a web address of the reader's own, which waits for a domain of ours", async () => {
    expect(await organisers()).not.toMatch(/web address|own address|own domain|\w\.example\b|photos\.\w+\./i);
  });
});
