import { env } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refundCheckout } from "../src/features/plans/stripe";
import { addEvent, checkoutDone, eventSession, ORIGIN, pageText, planOf, post, quiet, sendWebhook, signIn, stripeSignature, stubStripe, WEBHOOK_SECRET } from "./stripe-events";

let logs: ReturnType<typeof quiet>;
beforeEach(() => {
  logs = quiet();
});
afterEach(() => vi.restoreAllMocks());

async function freeEvent(name: string) {
  const email = `checkout-${name}@example.com`;
  return { ...(await addEvent(email)), cookie: await signIn(email), email };
}

const upgrade = (id: number, cookie: string) => post(`/host/events/${id}/upgrade`, cookie, { currency: "usd" });

describe("opening Checkout", () => {
  it("says nothing was charged and leads back to the price when Stripe is down", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 500 }));
    const { id, cookie } = await freeEvent("down");
    const res = await upgrade(id, cookie);
    expect(res.status).toBe(502);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    const page = await res.text();
    expect(page).toContain("You haven’t been charged.");
    expect(page).toContain(`href="/host/events/${id}/upgrade"`);
    expect(await planOf(id)).toBe("free");
  });

  it("logs why Stripe refused, without the key or the host's email", async () => {
    const { id, cookie, email } = await freeEvent("refused");
    const error = { type: "invalid_request_error", code: "email_invalid", message: `Invalid email address: ${email}` };
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ error }, { status: 400 }));
    expect((await upgrade(id, cookie)).status).toBe(502);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("connection lost"));
    expect((await upgrade(id, cookie)).status).toBe(502);
    expect(logs.error.mock.calls).toEqual([["checkout failed: status 400, type invalid_request_error, code email_invalid"], ["checkout failed: connection lost"]]);
  });

  it("closes about half an hour after it opens", async () => {
    const calls = stubStripe();
    const { id, cookie } = await freeEvent("expires");
    const before = Math.floor(Date.now() / 1000);
    await upgrade(id, cookie);
    const expiresAt = Number(calls[0]!.sent.expires_at);
    expect(expiresAt).toBeGreaterThanOrEqual(before + 30 * 60);
    expect(expiresAt).toBeLessThanOrEqual(before + 32 * 60);
  });

  it("charges a form without a currency in the currency of the visitor's country", async () => {
    const calls = stubStripe();
    const { id, cookie } = await freeEvent("no-currency");
    await exports.default.fetch(new Request(`${ORIGIN}/host/events/${id}/upgrade`, { method: "POST", redirect: "manual", headers: { cookie }, body: new URLSearchParams(), cf: { country: "GB" } as never }));
    expect(calls[0]!.sent).toMatchObject({ "line_items[0][price_data][unit_amount]": "1500", "line_items[0][price_data][currency]": "gbp" });
  });

  it("is only for the event's own host", async () => {
    const calls = stubStripe();
    const { id, token } = await freeEvent("owner");
    expect((await upgrade(id, await signIn("checkout-stranger@example.com"))).status).toBe(404);
    const guest = await upgrade(id, `guest_name=Ann; guest_id_${token}=a1a1a1a1-0000-0000-0000-000000000001`);
    expect(guest.status).toBe(302);
    expect(guest.headers.get("location")).toBe(`${ORIGIN}/login`);
    expect(calls).toEqual([]);
  });
});

describe("the upgrade link in the limit email and on the upload page", () => {
  it("opens the price for the signed-in host", async () => {
    const { id, cookie } = await freeEvent("link");
    const page = await pageText(`/host/events/${id}/upgrade`, cookie);
    expect(page).toMatch(/<dialog id="upgrade-sheet"[^>]* data-open-on-load=""/);
    expect(page).toContain("Up to 5,000 photos, and any number of guests");
    expect(page).toContain("Kept for 90 days after the event’s last day");
    expect(page).toContain("Slideshow, approval, password, invite-only and the surprise reveal");
    expect(page).toContain("You pay once, on Stripe. Changed your mind? Refund it from this event’s page within 14 days and get everything back.");
    expect(await pageText(`/host/events/${id}`, cookie)).not.toContain("data-open-on-load");
  });

  it("sends a signed-out visitor to sign in and back, without revealing the event", async () => {
    const { id } = await freeEvent("link-out");
    for (const eventId of [id, id + 100_000]) {
      const res = await exports.default.fetch(`${ORIGIN}/host/events/${eventId}/upgrade`, { redirect: "manual" });
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe(`${ORIGIN}/login?next=${encodeURIComponent(`/host/events/${eventId}/upgrade`)}`);
    }
    const login = await pageText(`/login?next=${encodeURIComponent(`/host/events/${id}/upgrade`)}`, "");
    expect(login).toContain(`<input type="hidden" name="next" value="/host/events/${id}/upgrade">`);
  });

  it("gives another host 404", async () => {
    const { id } = await freeEvent("link-owner");
    const other = await signIn("checkout-link-other@example.com");
    expect((await exports.default.fetch(`${ORIGIN}/host/events/${id}/upgrade`, { headers: { cookie: other } })).status).toBe(404);
  });
});

describe("coming back from Stripe", () => {
  it("says the event is upgraded once the payment is applied, and only then", async () => {
    stubStripe();
    const { id, cookie } = await freeEvent("return");
    const back = () => pageText(`/host/events/${id}?checkout=done`, cookie);
    const waiting = await back();
    expect(waiting).toContain('id="payment-confirming"');
    expect(waiting).toContain("Free plan");
    expect(waiting).not.toContain('id="payment-done"');
    await sendWebhook(checkoutDone(eventSession("return", id)));
    const upgraded = await back();
    expect(upgraded).toContain("Thanks, your payment went through. This event now has room for 5,000 photos, and an upload waiting in another tab carries on by itself.");
    expect(upgraded).not.toContain('id="payment-confirming"');
    expect(upgraded).not.toContain('id="upgrade-sheet"');
    expect(await pageText(`/host/events/${id}`, cookie)).not.toContain('id="payment-done"');
  });
});

describe("a webhook's signature", () => {
  const signed = async (body: string, signature: string | null) => {
    const headers: Record<string, string> = signature === null ? {} : { "stripe-signature": signature };
    return (await exports.default.fetch(`${ORIGIN}/stripe/webhook`, { method: "POST", headers, body })).status;
  };

  it("is needed, right and fresh, or nothing changes", async () => {
    const { id } = await freeEvent("unsigned");
    const body = checkoutDone(eventSession("unsigned", id));
    const anHourAgo = Math.floor(Date.now() / 1000) - 3600;
    for (const signature of [null, "", "v1=abc", "t=123", await stripeSignature(body, "whsec_other"), await stripeSignature(body, WEBHOOK_SECRET, anHourAgo), await stripeSignature(`${body} `)]) {
      expect(await signed(body, signature), String(signature)).toBe(400);
    }
    expect(await planOf(id)).toBe("free");
  });

  it("may be any one of two, as Stripe sends both while a secret is being changed", async () => {
    const { id } = await freeEvent("rotated");
    const body = checkoutDone(eventSession("rotated", id));
    const [timestamp, good] = (await stripeSignature(body)).split(",");
    expect(await signed(body, `${timestamp},v1=not-hex,v1=${"0".repeat(64)}`)).toBe(400);
    expect(await planOf(id)).toBe("free");
    expect(await signed(body, `${timestamp},v1=not-hex,v1=${"0".repeat(64)},${good}`)).toBe(204);
    expect(await planOf(id)).toBe("paid");
  });

  it("lets through events that pay for nothing, and changes nothing", async () => {
    const { id } = await freeEvent("other-events");
    for (const body of [checkoutDone(eventSession("expired", id), "checkout.session.expired"), "not json", "null", "{}"]) expect(await sendWebhook(body), body).toBe(204);
    expect(await planOf(id)).toBe("free");
  });
});

it("guesses no event from a number that isn't whole, and asks for the payment again", async () => {
  const { id } = await freeEvent("odd-id");
  for (const eventId of [`${id}abc`, `x${id}`, `${id}.0`, "-1", ""]) expect(await sendWebhook(checkoutDone(eventSession(`odd_${eventId}`, id, { metadata: { event_id: eventId } })))).toBe(500);
  expect(await planOf(id)).toBe("free");
  expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM payments WHERE stripe_session_id LIKE 'cs_odd_%'").first("n")).toBe(0);
});

describe("asking Stripe for a refund", () => {
  it("sends back the whole payment", async () => {
    const calls = stubStripe();
    expect(await refundCheckout(env, "cs_whole", "pi_whole")).toBe("pi_whole");
    expect(calls.map(({ sent }) => sent)).toEqual([{ payment_intent: "pi_whole", reason: "requested_by_customer" }]);
  });

  it("counts a payment already refunded in full as refunded, and any other refusal as not", async () => {
    const refuse = (code: string) => () => Response.json({ error: { type: "invalid_request_error", code } }, { status: 400 });
    stubStripe({ refund: refuse("charge_already_refunded") });
    expect(await refundCheckout(env, "cs_done", "pi_done")).toBe("pi_done");
    stubStripe({ refund: refuse("charge_disputed") });
    expect(await refundCheckout(env, "cs_disputed", "pi_disputed")).toBeNull();
  });
});
