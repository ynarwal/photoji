import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plans } from "../src/features/plans";
import { runExpiry } from "../src/index";
import { imageOfSize } from "./fake-images";
import { addEvent, addPhotos, chargeRefunded, checkoutDone, eventSession, packSession, photosOf, planOf, quiet, sendWebhook } from "./stripe-events";
import { clearStudios, DAY, FakeStripe, says, startStudio, visit } from "./studio-stripe";

const ON = { ...env, FEATURE_FLAG_STUDIO: "on" };
let stripe: FakeStripe;
let size = 4000;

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

type Event = { id: number; token: string };
const wordsOf = (page: string) => page.replace(/<(style|script)\b.*?<\/\1>/gs, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);
const nearItsEnd = () => ({ created_at: Date.now() - 25 * DAY, event_date: dayOf(Date.now() - 25 * DAY), expires_at: Date.now() + 5 * DAY });
const locationOf = (response: Response) => response.headers.get("location");
const read = async (path: string, email: string, country = "US") => (await visit(path, email, { country })).text();
const room = async ({ token }: Event, email: string, country = "US") => (await visit(`/e/${token}/photos/room`, email, { country })).json();
const start = (id: number, email: string, form: Record<string, string> = { currency: "usd", buy: "plan" }, flag: string | null = "on") => visit(`/host/events/${id}/upgrade`, email, { method: "POST", form, flag });
const checkouts = () => stripe.callsTo("POST", "/v1/checkout/sessions").map(({ sent }) => sent);

async function sendPhoto({ token }: Event, email: string): Promise<Response> {
  const form = new FormData();
  form.append("original", new File([imageOfSize("image/jpeg", ++size)], "a.jpg", { type: "image/jpeg" }));
  form.append("thumb", new File([imageOfSize("image/jpeg", 5)], "t.jpg", { type: "image/jpeg" }));
  return visit(`/e/${token}/photos`, email, { method: "POST", form });
}

async function companyEvent(email: string, columns = {}): Promise<Event> {
  const siteId = await env.DB.prepare("INSERT INTO sites (name, created_at) VALUES ('One Plan Acme', 1) RETURNING id").first<number>("id");
  await env.DB.prepare("INSERT INTO site_members (site_id, email, created_at) VALUES (?, ?, 1)").bind(siteId, email).run();
  return addEvent(email, { site_id: siteId!, ...columns });
}

describe("a photographer who reaches 200 photos", () => {
  it("starts the plan, comes back to the event, and the waiting photos go in", async () => {
    const email = "wedding@example.com";
    const event = await addEvent(email, { name: "Wedding" });
    await addPhotos(event.id, 199);
    expect((await sendPhoto(event, email)).status).toBe(201);
    const refused = await sendPhoto(event, email);
    expect([refused.status, await refused.text()]).toEqual([403, "This event is full. A free event has room for 200 photos. Start the monthly plan for room for 5,000 in each event, or delete photos you don’t need."]);
    expect(await room(event, email)).toEqual({ left: 0, upgrade: { price: "$9 a month", left: 4800, isMonthly: true } });

    const card = wordsOf(await read(`/host/events/${event.id}`, email));
    expect(card).toContain("Start the plan for room for 5,000, or open your event and delete photos you don’t need.");
    expect(card).toContain("Start the plan $9 a month");

    const sheet = await read(`/host/events/${event.id}/upgrade`, email);
    expect(sheet).toContain('data-open-on-load=""');
    expect(wordsOf(sheet)).toContain("Start the plan for $9 a month");
    expect(wordsOf(sheet)).not.toContain("$19");

    const toStripe = await start(event.id, email);
    expect(locationOf(toStripe)).toBe("https://checkout.stripe.com/c/pay/cs_studio_1");
    const [checkout] = checkouts();
    expect(checkout).toMatchObject({
      mode: "subscription",
      customer_email: email,
      "line_items[0][price_data][unit_amount]": "900",
      "line_items[0][price_data][product_data][name]": "Monthly plan, every event you shoot",
      success_url: `https://example.com/host/events/${event.id}?checkout=plan`,
      cancel_url: `https://example.com/host/events/${event.id}`,
    });

    const backPath = new URL(checkout!.success_url!).pathname + new URL(checkout!.success_url!).search;
    expect(await read(backPath, email)).toContain('id="payment-confirming"');
    await sendWebhook(says.checkoutDone(stripe.pay("cs_studio_1", "wedding")));
    const back = wordsOf(await read(backPath, email));
    expect(back).toContain("Thanks, your plan has started. This event now has room for 5,000 photos, and photos waiting in another tab carry on by themselves.");
    expect(back).toContain("200 of 5,000 photos");

    expect(await room(event, email)).toEqual({ left: 4800, upgrade: null });
    expect((await sendPhoto(event, email)).status).toBe(201);
    expect(await photosOf(event.id)).toBe(201);
    expect(await planOf(event.id)).toBe("studio");
  });

  it.each([["GB", "gbp", "700", "£7 a month"], ["FR", "eur", "800", "€8 a month"], ["AU", "aud", "1400", "A$14 a month"]])("in %s pays in %s the price they saw", async (country, currency, cents, shown) => {
    const email = `sees-${currency}@example.com`;
    const event = await addEvent(email);
    await addPhotos(event.id, 200);
    expect(await room(event, email, country)).toMatchObject({ upgrade: { price: shown } });
    const page = await read(`/host/events/${event.id}`, email, country);
    expect(page).toContain(`<span class="value">${shown}</span>`);
    expect(page).toContain(`<input type="hidden" name="currency" value="${currency}">`);
    await start(event.id, email, { currency, buy: "plan" });
    expect(checkouts()[0]).toMatchObject({ "line_items[0][price_data][currency]": currency, "line_items[0][price_data][unit_amount]": cents });
  });

  it("sees one event for $19 while the plan is off", async () => {
    const email = "still-off@example.com";
    const event = await addEvent(email);
    await addPhotos(event.id, 200);
    expect(await (await visit(`/e/${event.token}/photos/room`, email, { flag: null })).json()).toEqual({ left: 0, upgrade: { price: "$19", left: 4800, isMonthly: false } });
    expect(wordsOf(await (await visit(`/host/events/${event.id}/upgrade`, email, { flag: null })).text())).toContain("Pay $19");
    await start(event.id, email, { currency: "usd" }, null);
    expect(checkouts()[0]).toMatchObject({ mode: "payment", "line_items[0][price_data][unit_amount]": "1900", success_url: `https://example.com/host/events/${event.id}?checkout=done` });
  });
});

describe("the way to pay from an event", () => {
  it("never charges for something else than the page showed", async () => {
    const email = "old-page@example.com";
    const { id } = await addEvent(email);
    const answers = [await start(id, email, { currency: "usd" }), await start(id, email, { currency: "usd", buy: "plan" }, null)];
    for (const answer of answers) expect([answer.status, locationOf(answer)]).toEqual([303, `/host/events/${id}/upgrade`]);
    expect(stripe.calls).toEqual([]);
  });

  it("says when Stripe can't be reached, with a way back to the price", async () => {
    const email = "stripe-down@example.com";
    const { id } = await addEvent(email);
    stripe.failing.add("POST /v1/checkout/sessions");
    const answer = await start(id, email);
    expect(answer.status).toBe(502);
    expect(await answer.text()).toContain(`href="/host/events/${id}/upgrade"`);
  });

  it("covers the event at once when the plan already runs, without another payment", async () => {
    const email = "has-plan@example.com";
    await startStudio(stripe, "hasplan", email);
    const { id } = await addEvent(email);
    const answer = await start(id, email);
    expect([answer.status, locationOf(answer)]).toEqual([303, `/host/events/${id}?checkout=plan`]);
    expect(await planOf(id)).toBe("studio");
    expect(checkouts()).toEqual([]);
  });

  it("explains on the plan's page why a plan that is still closing can't start yet", async () => {
    const email = "closing-event@example.com";
    const subscription = await startStudio(stripe, "closingevent", email);
    const { id } = await addEvent(email);
    stripe.failing.add("DELETE /v1/subscriptions");
    await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
    expect(locationOf(await start(id, email))).toBe("/host/studio");
  });

  it("is only for the event's own host", async () => {
    const { id } = await addEvent("owner-only@example.com");
    expect((await start(id, "somebody-else@example.com")).status).toBe(404);
    expect(stripe.calls).toEqual([]);
  });
});

describe("what was bought before the plan went on sale", () => {
  it("still upgrades its event when a payment page opened earlier is paid, and can still be refunded", async () => {
    const email = "paid-late@example.com";
    const event = await addEvent(email, { event_date: new Date().toISOString().slice(0, 10) });
    expect(await sendWebhook(checkoutDone(eventSession("paid-late", event.id)))).toBe(204);
    const page = await read(`/host/events/${event.id}`, email);
    expect(page).toContain("Paid plan</h2>");
    expect(wordsOf(page)).toContain("Download them before then, or start the monthly plan to keep them longer.");
    const refunded = await visit(`/host/events/${event.id}/refund`, email, { method: "POST" });
    expect(locationOf(refunded)).toBe(`/host/events/${event.id}?refunded`);
    expect(await planOf(event.id)).toBe("free");
    const mail = stripe.mailsTo(email).at(-1)!;
    expect(mail.text).toContain("or start the monthly plan. It keeps each event for 90 days after its last day, and you can extend them while the plan runs.");
    expect(mail.text).not.toMatch(/upgrade it again|paid event/i);
    await startStudio(stripe, "paidlate", email);
    expect(await planOf(event.id)).toBe("studio");
  });

  it("a refund made in Stripe works too", async () => {
    const event = await addEvent("refund-late@example.com");
    await sendWebhook(checkoutDone(eventSession("refund-late", event.id)));
    expect(await sendWebhook(chargeRefunded("refund-late"))).toBe(204);
    expect(await planOf(event.id)).toBe("free");
  });

  it("offers a prepaid event first, and uses it", async () => {
    const email = "has-credits@example.com";
    const event = await addEvent(email);
    await sendWebhook(checkoutDone(packSession("has-credits", email)));
    const page = wordsOf(await read(`/host/events/${event.id}/upgrade`, email));
    expect(page).toContain("You have 5 prepaid events left. Upgrade ");
    expect(page).toMatch(/Use 1 of your 5 prepaid events.*Or start the monthly plan, for every event you shoot:.*Start the plan for \$9 a month/);
    expect(locationOf(await visit(`/host/events/${event.id}/use-prepaid`, email, { method: "POST" }))).toBe(`/host/events/${event.id}?checkout=prepaid`);
    expect(await planOf(event.id)).toBe("paid");
  });
});

describe("an event left on a plan that ended", () => {
  async function endedEvent(name: string): Promise<Event & { email: string }> {
    const email = `${name}@example.com`;
    const event = await addEvent(email, { name: "Left over" });
    const subscription = await startStudio(stripe, name, email);
    stripe.end(subscription);
    await sendWebhook(says.deleted(subscription));
    return { ...event, email };
  }

  it("asks for the plan again everywhere, and takes photos once it is back", async () => {
    const event = await endedEvent("left-over");
    const page = wordsOf(await read(`/host/events/${event.id}`, event.email));
    expect(page).toContain("Your plan has ended, so this event takes no new photos. Start the plan again, and it has room for 5,000 photos again.");
    expect(page).toMatch(/Start the plan again \$9 a month/);
    expect(page).not.toMatch(/\$19|buy this event/i);
    expect(await read(`/host/events/${event.id}/settings`, event.email)).toContain("Keep photos longer");
    expect(await read("/host", event.email)).toContain(`href="/host/events/${event.id}/upgrade" aria-label="Upgrade Left over"`);
    expect(wordsOf(await read("/host/studio", event.email))).toContain("Download what you want to keep, or start the plan again to add photos again.");
    expect(wordsOf(await read(`/e/${event.token}`, event.email))).toContain("To add more, start the plan again from the event’s page.");
    expect(await (await sendPhoto(event, event.email)).text()).toContain("start the plan again");
    const extended = await visit(`/host/events/${event.id}/extend`, event.email, { method: "POST" });
    expect([extended.status, await extended.text()]).toEqual([403, "Your plan has ended, so this event can’t be extended. Start the plan again first, then you can extend it."]);

    await start(event.id, event.email);
    await sendWebhook(says.checkoutDone(stripe.pay("cs_studio_1", "left-over-2")));
    expect((await sendPhoto(event, event.email)).status).toBe(201);
  });

  it("says in the warning email that the plan must be started before the event can be extended", async () => {
    const event = await endedEvent("left-over-warned");
    await env.DB.prepare("UPDATE events SET expires_at = ? WHERE id = ?").bind(Date.now() + 5 * DAY, event.id).run();
    await runExpiry(ON);
    const { text } = stripe.mailsTo(event.email).at(-1)!;
    expect(text).toContain("Or start the plan again, then extend this event by another 30 days:");
    expect(text).toContain(`/host/events/${event.id}/upgrade`);
    expect(text).not.toMatch(/buy this event/i);
  });
});

describe("emails about a free event", () => {
  it("lead to the plan when it is about to be deleted", async () => {
    const email = "warned-free@example.com";
    const event = await addEvent(email, nearItsEnd());
    await runExpiry(ON);
    const { text } = stripe.mailsTo(email).at(-1)!;
    expect(text).toContain("With the monthly plan it’s kept for 90 days after its last day, and you can extend it by another 30 days as often as you like.");
    expect(text).toContain(`/host/events/${event.id}/upgrade`);
    expect(text).not.toMatch(/upgrade the event|a paid one/i);
  });

  it("offer the plan to an event that was extended, then refunded, as it can be extended again", async () => {
    const email = "warned-extended@example.com";
    await addEvent(email, { ...nearItsEnd(), extended: 1 });
    await runExpiry(ON);
    expect(stripe.mailsTo(email).at(-1)!.text).toContain("With the monthly plan");
  });

  it("lead to the plan when it is nearly full", async () => {
    const email = "nearly-full@example.com";
    const event = await addEvent(email);
    await addPhotos(event.id, 159);
    await sendPhoto(event, email);
    const { text } = stripe.mailsTo(email).at(-1)!;
    expect(text).toContain("Start the monthly plan, and every event you shoot holds up to 5,000 photos and is kept for 90 days after its last day.");
    expect(text).toContain(`/host/events/${event.id}/upgrade`);
    expect(text).not.toContain("Upgrade");
  });
});

describe("the card on a free event's page", () => {
  it("says to start the plan when somebody tries to extend it", async () => {
    const email = "free-extend@example.com";
    const { id } = await addEvent(email);
    const refused = await visit(`/host/events/${id}/extend`, email, { method: "POST" });
    expect([refused.status, await refused.text()]).toEqual([403, "A free event can’t be extended. Start the monthly plan first."]);
  });

  it("asks for the plan by name, not for an upgrade of one event", async () => {
    const email = "free-card@example.com";
    const event = await addEvent(email);
    const card = async () => /<div class="sharecard upgrade-card">.*?<\/button>/s.exec(await read(`/host/events/${event.id}`, email))![0];
    expect(wordsOf(await card())).toContain("Start the plan for up to 5,000 photos, every feature and 90 days, in every event.");
    await addPhotos(event.id, 230);
    expect(wordsOf(await card())).toContain("To add more, start the plan or delete photos.");
    expect(await card()).not.toContain("Upgrade");
  });
});

describe("features a free event doesn't have", () => {
  it("are marked as part of the monthly plan, on every page that lists them", async () => {
    const email = "locked@example.com";
    const event = await addEvent(email, nearItsEnd());
    const share = await read(`/host/events/${event.id}`, email);
    expect(share).toMatch(/class="extend-soon" data-sheet="upgrade-sheet">Start the plan to keep it longer</);
    const [moreOptions, editEvent] = [await read(`/host/events/${event.id}/settings`, email), await read(`/host/events/${event.id}/edit`, email)];
    const soldWith = (page: string, id: string) => new RegExp(`<button[^>]*data-sheet="upgrade-sheet" id="${id}".*?</button>`, "s").exec(page)?.[0];
    for (const id of ["paid-features", "paid-host-controls", "keep-longer"]) expect(soldWith(moreOptions, id), id).toContain('<span class="plan-stamp">Monthly plan</span>');
    for (const id of ["paid-host-controls", "keep-longer"]) expect(soldWith(editEvent, id), id).toContain('<span class="plan-stamp">Monthly plan</span>');
    expect(wordsOf(soldWith(moreOptions, "paid-features")!)).toContain("Slideshow");
    for (const page of [share, moreOptions, editEvent]) expect(wordsOf(page)).not.toMatch(/Paid plan|Upgrade/);
  });
});

describe("with 5 free events", () => {
  it("the new event page asks for the plan, and links to it once", async () => {
    const email = "five-free@example.com";
    for (let made = 0; made < 5; made++) await addEvent(email);
    const page = await read("/host/new", email);
    expect(wordsOf(page)).toContain("You can have 5 free events at a time. To make another, start the monthly plan, delete one, or wait for one to expire.");
    expect(page.split('href="/host/studio"')).toHaveLength(2);
    expect(page).not.toContain("/upgrade");
    expect(page.match(/aria-label="Delete /g)).toHaveLength(5);
    await addEvent(email);
    expect(wordsOf(await read("/host/new", email))).toContain("To make another, start the monthly plan, delete 2 of them, or wait for 2 to expire.");
  });
});

describe("a company's event, which the plan doesn't cover", () => {
  it("shows no way to pay that leads nowhere", async () => {
    const email = "acme-host@example.com";
    const event = await companyEvent(email);
    await addPhotos(event.id, 200);
    for (const page of ["", "/upgrade", "/settings", "/guest-page", "/edit"]) expect(await read(`/host/events/${event.id}${page}`, email), page).not.toMatch(/"upgrade-sheet"|class="plan-stamp"|\$9|\$19/);
    expect(wordsOf(await read(`/host/events/${event.id}`, email))).toContain("To make room, open your event and delete photos you don’t need.");
    expect(await read("/host", email)).not.toContain("/upgrade");
    expect(await room(event, email)).toEqual({ left: 0, upgrade: null });
    expect(await (await sendPhoto(event, email)).text()).toBe("This event is full. A free event has room for 200 photos. To add more, delete photos you don’t need.");
    expect((await start(event.id, email)).status).toBe(403);
    expect(await (await visit(`/host/events/${event.id}/extend`, email, { method: "POST" })).text()).toBe("A free event can’t be extended.");
    expect(stripe.calls).toEqual([]);
  });

  it("is told in emails to download its photos or delete some, and offered no payment", async () => {
    const email = "acme-mails@example.com";
    const event = await companyEvent(email, nearItsEnd());
    await addPhotos(event.id, 159);
    await sendPhoto(event, email);
    await runExpiry(ON);
    const mails = stripe.mailsTo(email).map(({ text }) => text);
    expect(mails).toEqual([expect.stringContaining("To make room, delete photos you don’t need."), expect.stringContaining("A free event can’t be extended, so download every photo you want to keep before then.")]);
    for (const text of mails) expect(text).not.toMatch(/\/upgrade|monthly plan/);
  });

  it("can still use a prepaid event", async () => {
    const email = "acme-credits@example.com";
    const event = await companyEvent(email);
    await sendWebhook(checkoutDone(packSession("acme-credits", email)));
    const page = await read(`/host/events/${event.id}/upgrade`, email);
    expect(wordsOf(page)).toContain("Use 1 of your 5 prepaid events");
    expect(page).not.toMatch(/\$9|\$19/);
    expect(locationOf(await visit(`/host/events/${event.id}/use-prepaid`, email, { method: "POST" }))).toContain("checkout=prepaid");
    expect(await planOf(event.id)).toBe("paid");
  });

  it("offers nothing after its payment is refunded", async () => {
    const email = "acme-refund@example.com";
    const event = await companyEvent(email);
    await sendWebhook(checkoutDone(eventSession("acme-refund", event.id)));
    expect(wordsOf(await read(`/host/events/${event.id}`, email))).not.toContain("to keep them longer");
    await visit(`/host/events/${event.id}/refund`, email, { method: "POST" });
    expect(stripe.mailsTo(email).at(-1)!.text).not.toMatch(/\/upgrade|monthly plan/);
  });
});

it("keeps selling single events after the plan is switched off again, also to an event a plan left behind", async () => {
  const email = "off-again@example.com";
  const event = await addEvent(email);
  const subscription = await startStudio(stripe, "offagain", email);
  stripe.end(subscription);
  await sendWebhook(says.deleted(subscription));
  await start(event.id, email, { currency: "usd" }, null);
  expect(checkouts()[0]).toMatchObject({ mode: "payment", "line_items[0][price_data][unit_amount]": "1900" });
  await plans.everyFiveMinutes!(env);
  expect(await planOf(event.id)).toBe("studio");
});
