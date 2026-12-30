import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plans } from "../src/features/plans";
import { gigabytes, storageNews } from "../src/features/plans/studio/storage/usage";
import { addEvent, quiet, sendWebhook } from "./stripe-events";
import { clearStudios, FakeStripe, moveTime, says, startStudio, studioOf, visit, type FakeSubscription } from "./studio-stripe";

const GB = 1000 ** 3;
const NEAR = "Your plan’s 100 GB is nearly full";
const FULL = "Your plan’s 100 GB is full, so new uploads wait";

let stripe: FakeStripe;

beforeEach(async () => {
  await clearStudios();
  stripe = new FakeStripe();
  quiet();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await clearStudios();
});

type Holder = { email: string; id: number; subscription: FakeSubscription };

async function studioHolding(name: string, gigabytesUsed: number): Promise<Holder> {
  const email = `${name}@example.com`;
  const { id } = await addEvent(email);
  const subscription = await startStudio(stripe, name, email);
  await hold(id, gigabytesUsed);
  return { email, id, subscription };
}

const hold = (id: number, gigabytesUsed: number) => env.DB.prepare("UPDATE events SET photo_bytes = ? WHERE id = ?").bind(Math.round(gigabytesUsed * GB), id).run();
const runJob = () => plans.everyFiveMinutes!(env);
const page = async (path: string, email: string, flag: string | null = null) => (await visit(path, email, { flag })).text();
const storageMails = (email: string) => stripe.mailsTo(email).map(({ subject }) => subject).filter((subject) => subject.includes("100 GB"));

describe("gigabytes for people", () => {
  it("never rounds up to full, and shows a first photo", () => {
    expect([0, 1, 0.05 * GB, 0.26 * GB, 9.99 * GB, 10 * GB, 79.9 * GB, 99.999 * GB, 100 * GB, 120.5 * GB].map(gigabytes)).toEqual(["0", "0.1", "0.1", "0.2", "9.9", "10", "79", "99", "100", "120"]);
  });
});

describe("the storage bar", () => {
  it.each(["/host/studio", "/host"])("is on %s for a photographer on the plan, in GB", async (path) => {
    const { email } = await studioHolding("bar", 42.4);
    const html = await page(path, email);
    expect(html).toContain("<b>42</b> of 100 GB used");
    expect(html).toContain('<section class="storage" aria-label="Storage on your plan">');
    expect(html).not.toContain('class="storage-advice"');
  });

  it.each(["/host/studio", "/host"])("says on %s how to make room from 80%, and that uploads wait once full", async (path) => {
    const { email, id } = await studioHolding("advice", 80);
    const near = await page(path, email);
    expect(near).toContain("Nearly full.");
    expect(near).toContain("delete an event you’ve finished with, or let one expire");
    await hold(id, 100);
    const full = await page(path, email);
    expect(full).toContain("Full, so new uploads wait.");
    expect(full).toContain("Nothing is deleted to make room");
    expect(full).toContain("delete an event you’ve finished with, or let one expire");
  });

  it("counts every running event once, and no expired or separately bought one", async () => {
    const { email, id } = await studioHolding("counts", 10);
    const { id: studioId } = (await studioOf(email))!;
    await addEvent(email, { plan: "studio", studio_id: studioId, photo_bytes: 20 * GB });
    await addEvent(email, { plan: "studio", studio_id: studioId, photo_bytes: 90 * GB, expires_at: Date.now() - 1 });
    await addEvent(email, { plan: "paid", studio_id: studioId, photo_bytes: 90 * GB });
    expect(await page("/host/studio", email)).toContain("<b>30</b> of 100 GB used");
    await env.DB.prepare("DELETE FROM events WHERE id = ?").bind(id).run();
    expect(await page("/host", email)).toContain("<b>20</b> of 100 GB used");
  });

  it("isn't shown to anyone else, or once the plan has ended", async () => {
    await addEvent("nobody-bar@example.com");
    expect(await page("/host", "nobody-bar@example.com", "on")).not.toContain("100 GB used");
    const { email, subscription } = await studioHolding("over", 50);
    await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
    for (const path of ["/host", "/host/studio"]) expect(await page(path, email)).not.toContain("100 GB used");
  });
});

describe("which storage email is due", () => {
  it("is one at 80% and one when full, and a jump straight to full sends only that one", () => {
    expect(storageNews("nothing", 79.9 * GB)).toBeNull();
    expect(storageNews("nothing", 80 * GB)).toEqual({ told: "nearly full", sends: true });
    expect(storageNews("nothing", 100 * GB)).toEqual({ told: "full", sends: true });
    expect(storageNews("nearly full", 99.9 * GB)).toBeNull();
    expect(storageNews("nearly full", 100 * GB)).toEqual({ told: "full", sends: true });
    expect(storageNews("full", 110 * GB)).toBeNull();
  });

  it("is due again only once use has dropped a whole GB below, so one deleted photo changes nothing", () => {
    expect(storageNews("full", 99.5 * GB)).toBeNull();
    expect(storageNews("full", 98.9 * GB)).toEqual({ told: "nearly full", sends: false });
    expect(storageNews("full", 50 * GB)).toEqual({ told: "nothing", sends: false });
    expect(storageNews("full", 79.5 * GB)).toEqual({ told: "nearly full", sends: false });
    expect(storageNews("nearly full", 79.5 * GB)).toBeNull();
    expect(storageNews("nearly full", 78.9 * GB)).toEqual({ told: "nothing", sends: false });
  });
});

describe("the storage emails", () => {
  it("go once each as storage fills, and again only after it has dropped and filled again", async () => {
    const { email, id } = await studioHolding("mails", 79);
    await runJob();
    expect(storageMails(email)).toEqual([]);
    for (const used of [80, 85, 100, 101]) {
      await hold(id, used);
      await runJob();
      await runJob();
    }
    expect(storageMails(email)).toEqual([NEAR, FULL]);
    await hold(id, 85);
    await runJob();
    expect(storageMails(email)).toEqual([NEAR, FULL]);
    await hold(id, 100);
    await runJob();
    expect(storageMails(email)).toEqual([NEAR, FULL, FULL]);
    await hold(id, 10);
    await runJob();
    await hold(id, 82);
    await runJob();
    expect(storageMails(email)).toEqual([NEAR, FULL, FULL, NEAR]);
  });

  it("say how much is used, that nothing is deleted, and how to make room", async () => {
    const { email, id } = await studioHolding("words", 81);
    await runJob();
    const near = stripe.mailsTo(email).at(-1)!.text;
    expect(near).toContain("81 GB");
    expect(near).toContain("delete an event you’ve finished with, or let one expire");
    await hold(id, 100);
    await runJob();
    const full = stripe.mailsTo(email).at(-1)!.text;
    expect(full).toContain("Nothing is deleted to make room");
    expect(full).toContain("carry on by themselves");
  });

  it("are tried again when sending fails, and one runs at a time", async () => {
    const { email } = await studioHolding("retry", 90);
    stripe.mailWorks = false;
    await runJob();
    expect(storageMails(email)).toEqual([]);
    stripe.mailWorks = true;
    await Promise.all([runJob(), runJob()]);
    expect(storageMails(email)).toEqual([NEAR]);
  });

  it("stop once the plan has ended", async () => {
    const { email, subscription } = await studioHolding("silent", 90);
    moveTime(subscription.periodEnd + 15 * 24 * 60 * 60 * 1000 - Date.now());
    await runJob();
    expect(storageMails(email)).toEqual([]);
  });
});

describe("what happens to extensions when the plan ends", () => {
  it("is said where they extend, and beside the way to cancel", async () => {
    const { email, id, subscription } = await studioHolding("warned", 1);
    const settings = await page(`/host/events/${id}/settings`, email);
    expect(settings).toContain("If the plan ends, the days you add are gone");
    const words = "Any days you added by extending an event end with the plan";
    expect(await page("/host/studio", email)).toContain(words);
    subscription.cancelAt = subscription.periodEnd;
    await sendWebhook(says.changed(subscription));
    expect(await page("/host/studio", email)).toContain(words);
  });
});
