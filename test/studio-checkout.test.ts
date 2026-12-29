import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plans } from "../src/features/plans";
import { addEvent, OUR_SITE, quiet, sendWebhook } from "./stripe-events";
import { clearStudios, DAY, FakeStripe, moveTime, says, startStudio, studioOf, visit } from "./studio-stripe";

const PAGE = "/host/studio";
const PATHS = [["GET", PAGE], ["POST", PAGE], ["GET", `${PAGE}/manage`], ["POST", `${PAGE}/refund`]] as const;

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

const subscribe = (email: string, options: { form?: Record<string, string>; country?: string } = {}) => visit(PAGE, email, { method: "POST", ...options });
const checkouts = () => env.DB.prepare("SELECT COUNT(*) AS n FROM studio_checkouts").first<number>("n");
const locationOf = (response: Response) => response.headers.get("location");

describe("while the studio flag is off", () => {
  it.each([null, "off", "", "true"])("answers 404 on every page to anyone without a subscription and says nothing about it, with the flag %s", async (flag) => {
    await startStudio(stripe, "flag", "flag@example.com");
    await env.DB.prepare("INSERT INTO studios (email) VALUES ('never-paid@example.com')").run();
    const before = stripe.calls.length;
    for (const [method, path] of PATHS) {
      for (const email of [null, "never-paid@example.com", "nobody@example.com"]) {
        const response = await visit(path, email, { method, flag });
        expect(response.status, `${method} ${path}`).toBe(404);
        expect(await response.text()).not.toContain("Studio");
      }
    }
    for (const email of ["never-paid@example.com", "nobody@example.com"]) expect(await (await visit("/host", email, { flag })).text()).not.toContain(PAGE);
    expect(stripe.calls).toHaveLength(before);
    expect(await checkouts()).toBe(0);
  });

  it.each([null, "off", "", "true"])("a subscriber can still see, manage and refund their plan, but not start one, with the flag %s", async (flag) => {
    const email = "stays@example.com";
    const subscription = await startStudio(stripe, "stays", email);
    expect(await (await visit("/host", email, { flag })).text()).toContain(`href="${PAGE}"`);
    const page = await visit(PAGE, email, { flag });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('id="studio-active"');
    expect(locationOf(await visit(`${PAGE}/manage`, email, { flag }))).toBe("https://billing.stripe.com/p/session/cus_stays");
    expect((await visit(PAGE, email, { method: "POST", flag })).status).toBe(404);
    expect(locationOf(await visit(`${PAGE}/refund`, email, { method: "POST", flag }))).toBe(`${PAGE}?refunded`);
    expect(stripe.refunded).toEqual(new Set([subscription.invoice.paymentIntent]));
    expect(await studioOf(email)).toMatchObject({ state: "ended", why_ended: "refunded" });
    expect(await checkouts()).toBe(0);
  });

  it("a host whose plan has ended still sees when their events go, with nothing for sale", async () => {
    const email = "was-studio@example.com";
    const { id } = await addEvent(email);
    const subscription = await startStudio(stripe, "wasstudio", email);
    stripe.end(subscription);
    await sendWebhook(says.deleted(subscription));
    const page = await (await visit(PAGE, email, { flag: null })).text();
    expect(page).toContain('id="studio-ended"');
    expect(page).toContain(`/host/events/${id}`);
    expect(page).not.toContain('id="studio-offer"');
    expect(page).not.toContain("<form");
    expect((await visit(PAGE, email, { method: "POST", flag: null })).status).toBe(404);
    expect(await checkouts()).toBe(0);
  });

  it("offers nothing new while Stripe is still closing the old plan", async () => {
    const email = "closing-off@example.com";
    const subscription = await startStudio(stripe, "closingoff", email);
    stripe.failing.add("DELETE /v1/subscriptions");
    await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
    expect(await studioOf(email)).toMatchObject({ state: "stopping" });
    expect(await (await visit(PAGE, email, { flag: null })).text()).not.toContain("start a new one");
    expect(await (await visit(PAGE, email)).text()).toContain("start a new one");
  });

  it("still handles the messages about a subscription that exists", async () => {
    expect(env.FEATURE_FLAG_STUDIO).toBeUndefined();
    const subscription = await startStudio(stripe, "flagless", "flagless@example.com");
    stripe.end(subscription);
    expect(await sendWebhook(says.deleted(subscription))).toBe(204);
    expect(await studioOf("flagless@example.com")).toMatchObject({ state: "ended" });
  });
});

describe("starting the plan", () => {
  it.each([["US", "usd", "1900", "$19"], ["GB", "gbp", "1500", "£15"], ["FR", "eur", "1700", "€17"], ["AU", "aud", "2900", "A$29"]])("costs a host in %s the price in %s", async (country, currency, cents, shown) => {
    const email = `price-${currency}@example.com`;
    expect(await (await visit(PAGE, email, { country })).text()).toContain(`<b>${shown}</b> a month`);
    const response = await subscribe(email, { form: { currency } });
    expect(response.status).toBe(303);
    expect(locationOf(response)).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    expect(stripe.callsTo("POST", "/v1/checkout/sessions")[0]?.sent).toMatchObject({
      mode: "subscription",
      customer_email: email,
      "line_items[0][price_data][currency]": currency,
      "line_items[0][price_data][unit_amount]": cents,
      "line_items[0][price_data][recurring][interval]": "month",
      "metadata[site]": OUR_SITE,
      "metadata[kind]": "studio",
      "metadata[host_email]": email,
      "subscription_data[metadata][site]": OUR_SITE,
      "subscription_data[metadata][kind]": "studio",
      "subscription_data[metadata][host_email]": email,
      success_url: `https://example.com${PAGE}?checkout=done`,
      cancel_url: `https://example.com${PAGE}`,
    });
  });

  it("refuses a currency it has no price for", async () => {
    expect((await subscribe("odd@example.com", { form: { currency: "jpy" } })).status).toBe(400);
    expect(stripe.calls).toEqual([]);
  });

  it("opens one payment page for two tabs at once", async () => {
    const answers = await Promise.all([1, 2, 3].map(() => subscribe("tabs@example.com")));
    expect(new Set(answers.map(locationOf))).toEqual(new Set(["https://checkout.stripe.com/c/pay/cs_studio_1"]));
    expect(stripe.callsTo("POST", "/v1/checkout/sessions")).toHaveLength(1);
  });

  it("opens no payment page for a host who has the plan", async () => {
    await startStudio(stripe, "has", "has@example.com");
    const response = await subscribe("has@example.com");
    expect([response.status, locationOf(response)]).toEqual([303, PAGE]);
    expect(stripe.callsTo("POST", "/v1/checkout/sessions")).toEqual([]);
  });

  it("starts the plan when a paid page's message never came and the host tries again", async () => {
    await subscribe("silent@example.com");
    stripe.pay("cs_studio_1", "silent");
    const response = await subscribe("silent@example.com");
    expect([response.status, locationOf(response)]).toEqual([303, PAGE]);
    expect(await studioOf("silent@example.com")).toMatchObject({ state: "active", subscription_id: "sub_silent" });
    expect(stripe.callsTo("POST", "/v1/checkout/sessions")).toHaveLength(1);
    expect(await checkouts()).toBe(0);
  });

  it("opens a new page once the old one has closed", async () => {
    await subscribe("closed@example.com");
    stripe.sessions.get("cs_studio_1")!.status = "expired";
    expect(locationOf(await subscribe("closed@example.com"))).toBe("https://checkout.stripe.com/c/pay/cs_studio_2");
  });

  it("can be tried again after Stripe refuses to open a page", async () => {
    stripe.failing.add("POST /v1/checkout/sessions");
    const refused = await subscribe("refused@example.com");
    expect(refused.status).toBe(502);
    expect(await refused.text()).toContain("You haven’t been charged");
    stripe.failing.clear();
    expect((await subscribe("refused@example.com")).status).toBe(303);
  });

  it("waits while the last plan is still being closed at Stripe", async () => {
    const subscription = await startStudio(stripe, "closing", "closing@example.com");
    stripe.failing.add("DELETE /v1/subscriptions");
    await sendWebhook(says.refunded(subscription.invoice.paymentIntent));
    expect(locationOf(await subscribe("closing@example.com"))).toBe(PAGE);
    expect(stripe.callsTo("POST", "/v1/checkout/sessions")).toEqual([]);
    const page = await (await visit(PAGE, "closing@example.com")).text();
    expect(page).toContain('id="studio-closing"');
    expect(page).not.toContain("Start the Studio plan</button>");
  });

  it("says the payment is being confirmed until it is", async () => {
    await subscribe("returning@example.com");
    const subscription = stripe.pay("cs_studio_1", "returning");
    expect(await (await visit(`${PAGE}?checkout=done`, "returning@example.com")).text()).toContain('id="payment-confirming"');
    await sendWebhook(says.checkoutDone(subscription));
    const page = await (await visit(`${PAGE}?checkout=done`, "returning@example.com")).text();
    expect(page).not.toContain('id="payment-confirming"');
    expect(page).toContain('id="studio-active"');
  });
});

describe("a checkout nobody told us about", () => {
  it("starts the plan within five minutes of being paid", async () => {
    await subscribe("missed@example.com");
    stripe.pay("cs_studio_1", "missed");
    moveTime(5 * 60_000 + 1000);
    await plans.everyFiveMinutes!(env);
    expect(await studioOf("missed@example.com")).toMatchObject({ state: "active" });
    expect(await checkouts()).toBe(0);
  });

  it("starts the plan of the host who opened it, even when Stripe's messages can't be read", async () => {
    await subscribe("garbled@example.com");
    const subscription = stripe.pay("cs_studio_1", "garbled");
    subscription.metadata.host_email = "broken";
    expect(await sendWebhook(says.checkoutDone(subscription))).toBe(500);
    moveTime(5 * 60_000 + 1000);
    await plans.everyFiveMinutes!(env);
    expect(await studioOf("garbled@example.com")).toMatchObject({ state: "active", subscription_id: subscription.id });
  });

  it("is looked at until it closes, then forgotten", async () => {
    await subscribe("left@example.com");
    moveTime(5 * 60_000 + 1000);
    await plans.everyFiveMinutes!(env);
    expect(await checkouts()).toBe(1);
    stripe.sessions.get("cs_studio_1")!.status = "expired";
    moveTime(5 * 60_000 + 1000);
    await plans.everyFiveMinutes!(env);
    expect(await checkouts()).toBe(0);
    expect(await studioOf("left@example.com")).toMatchObject({ state: "none" });
  });

  it("is given up on when a slow payment hasn't come 14 days later", async () => {
    await subscribe("slow@example.com");
    const subscription = stripe.pay("cs_studio_1", "slow");
    subscription.invoice.status = "open";
    subscription.status = "past_due";
    expect(locationOf(await subscribe("slow@example.com"))).toBe(`${PAGE}?checkout=done`);
    moveTime(DAY);
    await plans.everyFiveMinutes!(env);
    expect([await checkouts(), subscription.status]).toEqual([1, "past_due"]);
    moveTime(14 * DAY);
    await plans.everyFiveMinutes!(env);
    expect([await checkouts(), subscription.status]).toEqual([0, "canceled"]);
  });
});

describe("managing the plan on Stripe", () => {
  it("opens the page of the signed-in host's own customer", async () => {
    await startStudio(stripe, "mine", "mine@example.com");
    await startStudio(stripe, "other", "other@example.com");
    expect(locationOf(await visit(`${PAGE}/manage`, "mine@example.com"))).toBe("https://billing.stripe.com/p/session/cus_mine");
    expect(stripe.callsTo("POST", "/v1/billing_portal/sessions")[0]?.sent).toEqual({ customer: "cus_mine", return_url: `https://example.com${PAGE}` });
  });

  it("asks Stripe for nothing for a host with no plan", async () => {
    await startStudio(stripe, "other2", "other2@example.com");
    const before = stripe.calls.length;
    expect(locationOf(await visit(`${PAGE}/manage`, "without@example.com"))).toBe(PAGE);
    expect(stripe.calls).toHaveLength(before);
  });

  it("says so when Stripe doesn't open it", async () => {
    await startStudio(stripe, "shut", "shut@example.com");
    stripe.failing.add("POST /v1/billing_portal");
    expect((await visit(`${PAGE}/manage`, "shut@example.com")).status).toBe(502);
  });
});

describe("refunding the first payment", () => {
  const refund = (email: string) => visit(`${PAGE}/refund`, email, { method: "POST" });

  it("gives it back and ends the plan", async () => {
    const subscription = await startStudio(stripe, "back", "back@example.com");
    expect(await (await visit(PAGE, "back@example.com")).text()).toContain("Refund and end the plan");
    const response = await refund("back@example.com");
    expect([response.status, locationOf(response)]).toEqual([303, `${PAGE}?refunded`]);
    expect(stripe.refunded).toEqual(new Set([subscription.invoice.paymentIntent]));
    expect(subscription.status).toBe("canceled");
    expect(await studioOf("back@example.com")).toMatchObject({ state: "ended", why_ended: "refunded" });
    expect(await (await visit(`${PAGE}?refunded`, "back@example.com")).text()).toContain('id="studio-refunded"');
  });

  it("refuses 14 days after the payment", async () => {
    await startStudio(stripe, "old", "old@example.com", Date.now() - 14 * DAY - 1000);
    expect((await refund("old@example.com")).status).toBe(400);
    expect(await (await visit(PAGE, "old@example.com")).text()).not.toContain("Refund and end the plan");
    expect(stripe.refunded.size).toBe(0);
  });

  it("refuses a later month, however recent", async () => {
    const subscription = await startStudio(stripe, "month2", "month2@example.com", Date.now() - 30 * DAY);
    stripe.renew(subscription, 2);
    await sendWebhook(says.invoice("paid", subscription));
    expect((await refund("month2@example.com")).status).toBe(400);
    expect(stripe.refunded.size).toBe(0);
  });

  it("refuses a second one for the same email, for good", async () => {
    await startStudio(stripe, "once", "once@example.com");
    await refund("once@example.com");
    expect(await (await visit(PAGE, "once@example.com")).text()).toContain("You’ve had one refund");
    const next = await startStudio(stripe, "once_more", "once@example.com");
    expect((await refund("once@example.com")).status).toBe(400);
    expect(await (await visit(PAGE, "once@example.com")).text()).not.toContain("Refund and end the plan");
    expect(next.status).toBe("active");
  });

  it("keeps the plan when Stripe refuses the refund", async () => {
    await startStudio(stripe, "no", "no@example.com");
    stripe.failing.add("POST /v1/refunds");
    const response = await refund("no@example.com");
    expect(response.status).toBe(502);
    expect(await response.text()).toContain("Your Studio plan is still on.");
    expect(await studioOf("no@example.com")).toMatchObject({ state: "active" });
  });
});

describe("one host and another's plan", () => {
  it("never shows, uses, refunds or cancels it", async () => {
    const subscription = await startStudio(stripe, "owner", "owner@example.com");
    const before = stripe.calls.length;
    const page = await (await visit(PAGE, "stranger@example.com")).text();
    expect(page).toContain('id="studio-offer"');
    expect(page).not.toContain("owner@example.com");
    expect(page).not.toContain('id="studio-active"');
    expect((await visit(`${PAGE}/refund`, "stranger@example.com", { method: "POST" })).status).toBe(400);
    expect(locationOf(await visit(`${PAGE}/manage`, "stranger@example.com"))).toBe(PAGE);
    expect(stripe.calls).toHaveLength(before);
    expect(subscription.status).toBe("active");
    expect(await studioOf("owner@example.com")).toMatchObject({ state: "active" });
  });

  it("asks a visitor who isn't signed in to sign in first", async () => {
    for (const [method, path] of PATHS) {
      const response = await visit(path, null, { method });
      expect([response.status, locationOf(response)]).toEqual([302, `https://example.com/login?next=${encodeURIComponent(PAGE)}`]);
    }
    expect(stripe.calls).toEqual([]);
  });
});
