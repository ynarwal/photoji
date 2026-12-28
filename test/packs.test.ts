import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PACK_COUNTS, packCost } from "../src/features/plans/packs";
import { price } from "../src/features/plans/prices";
import { spendPackCredit } from "../src/features/plans/queries";
import { addEvent, checkoutDone, creditsOf, eventSession, ORIGIN, packSession, pageText, planOf, post, quiet, sendWebhook, signIn, stubStripe } from "./stripe-events";

const DAY_MS = 86_400_000;

beforeEach(() => void quiet());
afterEach(() => vi.restoreAllMocks());

async function photographer(name: string) {
  const email = `packs-${name}@example.com`;
  return { email, cookie: await signIn(email) };
}

const buy = (name: string, email: string) => sendWebhook(checkoutDone(packSession(name, email)));
const use = (id: number, cookie: string) => post(`/host/events/${id}/use-prepaid`, cookie);
const usedOn = async (email: string) => (await creditsOf(email)).map(({ event_id }) => event_id).filter((id) => id !== null);

describe("buying a pack of events", () => {
  it("offers every count, each with the price Checkout charges and what it saves", async () => {
    const { email, cookie } = await photographer("page");
    const page = await pageText("/host/packs", cookie);
    const radios = [...page.matchAll(/<input type="radio" name="events" value="([^"]+)"( checked)?/g)].map(([, value, checked]) => ({ value, isChecked: checked !== undefined }));
    expect(radios).toEqual(PACK_COUNTS.map((count) => ({ value: String(count), isChecked: count === 5 })));
    for (const events of PACK_COUNTS) {
      const { each, total, saved } = packCost(events, "usd");
      expect(page).toContain(`<p class="quote count of-${events}"><b>${price(total, "usd")}</b> <span>once. That’s ${price(each, "usd")} an event, and you save ${price(saved, "usd")}.</span></p>`);
    }
    expect(page).toContain("Each event holds up to 5,000 photos, has every paid feature and is kept for 90 days after its last day.");
    expect(page).toContain(`Unused events never expire, and they belong to ${email}. Changed your mind? Get a full refund within 14 days if you haven’t used any.`);
    expect(page).not.toContain('id="pack-left"');
  });

  it.each([["GB", "gbp", "£42.75"], ["DE", "eur", "€48.45"], ["AU", "aud", "A$82.65"], ["NZ", "usd", "$54.15"]])("shows the price in %s and posts %s", async (country, currency, shown) => {
    const { cookie } = await photographer(`country-${country}`);
    const page = await pageText("/host/packs", cookie, country);
    expect(page).toContain(`<b>${shown}</b>`);
    expect(page).toContain(`name="currency" value="${currency}"`);
  });

  it.each([["usd", "10450"], ["gbp", "8250"], ["eur", "9350"], ["aud", "15950"]])("charges ten events in %s, tied to the photographer's email", async (currency, cents) => {
    const calls = stubStripe();
    const { email, cookie } = await photographer(`buy-${currency}`);
    const res = await post("/host/packs", cookie, { events: "10", currency, amount: "1" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://checkout.stripe.com/c/pay/cs_new");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.sent).toMatchObject({
      mode: "payment",
      customer_email: email,
      success_url: `${ORIGIN}/host/packs?bought={CHECKOUT_SESSION_ID}`,
      "line_items[0][price_data][unit_amount]": cents,
      "line_items[0][price_data][currency]": currency,
      "line_items[0][price_data][product_data][name]": "Pack of 10 photo events, up to 5,000 photos each",
      "metadata[kind]": "event_pack",
      "metadata[events]": "10",
      "metadata[host_email]": email,
    });
    expect(await creditsOf(email)).toEqual([]);
  });

  it("refuses a count or currency we don't sell, without calling Stripe", async () => {
    const calls = stubStripe();
    const { cookie } = await photographer("refused");
    for (const form of [{}, { events: "11" }, { events: "5", currency: "chf" }]) expect((await post("/host/packs", cookie, form)).status).toBe(400);
    const notAForm = await exports.default.fetch(`${ORIGIN}/host/packs`, { method: "POST", headers: { cookie }, body: "not a form" });
    expect(await notAForm.text()).toBe("Please reload the page, then pick how many events you want.");
    expect(calls).toEqual([]);
  });

  it("leads back to the packs when Stripe can't open the payment page", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 500 }));
    const { cookie } = await photographer("down");
    const res = await post("/host/packs", cookie, { events: "5" });
    expect(res.status).toBe(502);
    expect(await res.text()).toContain('href="/host/packs"');
  });

  it("brings a signed-out visitor back to the page after they sign in", async () => {
    const login = await pageText(`/login?next=${encodeURIComponent("/host/packs")}`, "");
    expect(login).toContain('name="next" value="/host/packs"');
    expect(login).toContain("Sign in to see your event packs.");
  });
});

describe("the event packs page after paying", () => {
  it("thanks the photographer with the number they just bought, not all they hold", async () => {
    const { email, cookie } = await photographer("thanks");
    await buy("thanks_first", email);
    expect(await pageText("/host/packs?bought=cs_thanks_second", cookie)).toContain('id="pack-confirming"');
    await sendWebhook(checkoutDone(packSession("thanks_second", email, { metadata: { events: "3" } })));
    const page = await pageText("/host/packs?bought=cs_thanks_second", cookie);
    expect(page).toContain("Your 3 events are ready to use.");
    expect(page).toContain("<b>8</b> of 8 prepaid events left");
    expect(await pageText("/host/packs?refunded", cookie)).toContain('id="pack-refunded"');
    const plain = await pageText("/host/packs", cookie);
    expect(["pack-refunded", "pack-confirming", "pack-done"].filter((id) => plain.includes(`id="${id}"`))).toEqual([]);
  });
});

describe("using a prepaid event", () => {
  it("makes a free event a paid one for 90 days and takes one from the pack", async () => {
    const { email, cookie } = await photographer("use");
    const { id } = await addEvent(email);
    await buy("use", email);
    const sheet = await pageText(`/host/events/${id}`, cookie);
    expect(sheet).toContain("Use 1 of your 5 prepaid events");
    expect(sheet).toContain("You have 5 prepaid events left.");
    const res = await use(id, cookie);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`/host/events/${id}?checkout=prepaid`);
    expect(await planOf(id)).toBe("paid");
    const expiresAt = await env.DB.prepare("SELECT expires_at FROM events WHERE id = ?").bind(id).first<number>("expires_at");
    expect(expiresAt! - Date.now()).toBeGreaterThan(88 * DAY_MS);
    expect(await usedOn(email)).toEqual([id]);
    const back = await pageText(`/host/events/${id}?checkout=prepaid`, cookie);
    expect(back).toContain("You used a prepaid event. This event now has room for 5,000 photos.");
    expect(back).not.toContain('id="refund-sheet"');
  });

  it("takes one when it is tapped twice at once", async () => {
    const { email, cookie } = await photographer("double");
    const { id } = await addEvent(email);
    await buy("double", email);
    expect((await Promise.all([use(id, cookie), use(id, cookie)])).map((res) => res.status).filter((status) => status === 303).length).toBeGreaterThan(0);
    expect(await usedOn(email)).toEqual([id]);
  });

  it("gives the last one to only one of two events", async () => {
    const { email, cookie } = await photographer("last");
    const [first, second] = [await addEvent(email), await addEvent(email)];
    await buy("last", email);
    await env.DB.prepare("DELETE FROM pack_credits WHERE buyer_email = ? AND number > 1").bind(email).run();
    expect((await Promise.all([use(first.id, cookie), use(second.id, cookie)])).map((res) => res.status).sort()).toEqual([303, 400]);
    expect([await planOf(first.id), await planOf(second.id)].sort()).toEqual(["free", "paid"]);
  });

  it("refuses a photographer with none, and never spends another's", async () => {
    const [has, hasNone] = [await photographer("has"), await photographer("has-none")];
    await buy("has", has.email);
    const { id } = await addEvent(hasNone.email);
    const refused = await use(id, hasNone.cookie);
    expect(refused.status).toBe(400);
    expect(await refused.text()).toBe("You have no prepaid events left.");
    expect((await use(id, has.cookie)).status).toBe(404);
    expect(await planOf(id)).toBe("free");
    expect(await usedOn(has.email)).toEqual([]);
  });

  it("spends nothing on an event that is paid for, from before prices, or deleted", async () => {
    const { email, cookie } = await photographer("nothing");
    await buy("nothing", email);
    for (const plan of ["paid", "guests_25", "before_pricing"]) {
      const { id } = await addEvent(email, { plan });
      expect((await use(id, cookie)).status, plan).toBe(400);
      expect(await planOf(id)).toBe(plan);
    }
    expect(await spendPackCredit(env, 987_655, email)).toBe("none-left");
    expect(await usedOn(email)).toEqual([]);
  });

  it("isn't given back when the event is deleted", async () => {
    const { email, cookie } = await photographer("deleted");
    const { id } = await addEvent(email);
    await buy("deleted", email);
    await use(id, cookie);
    await env.DB.prepare("DELETE FROM events WHERE id = ?").bind(id).run();
    expect(await pageText("/host/packs", cookie)).toContain("<b>4</b> of 5 prepaid events left");
  });

  it("lets a second payment for the same event be given back", async () => {
    const calls = stubStripe();
    const { email, cookie } = await photographer("both");
    const { id } = await addEvent(email);
    await buy("both", email);
    await use(id, cookie);
    expect(await sendWebhook(checkoutDone(eventSession("both_event", id)))).toBe(204);
    expect(calls.map(({ path, sent }) => [path, sent.payment_intent])).toEqual([["/v1/refunds", "pi_both_event"]]);
    expect(await planOf(id)).toBe("paid");
  });
});
