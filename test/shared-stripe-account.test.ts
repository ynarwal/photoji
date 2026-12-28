import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOurMark } from "../src/features/plans/stripe";
import { addEvent, chargeRefunded, checkoutDone, creditsOf, disputeClosed, eventSession, OUR_SITE, packSession, planOf, post, quiet, refundsIn, sendWebhook, signIn, stubStripe } from "./stripe-events";

const OTHER_SITE = "everyone.camera";
const STRANGERS = [undefined, "", OTHER_SITE, `photos.${OUR_SITE}`, `${OUR_SITE}.example.com`];
const markedAs = (site: string | undefined) => (session: { metadata: Record<string, string> }) => {
  const { site: _ours, ...rest } = session.metadata;
  return { ...session, metadata: site === undefined ? rest : { ...rest, site } };
};

let logs: ReturnType<typeof quiet>;
beforeEach(() => {
  logs = quiet();
});
afterEach(() => vi.restoreAllMocks());

describe("isOurMark", () => {
  it("takes the site's own hostname and the old one that redirects to it", () => {
    expect(isOurMark(OUR_SITE)).toBe(true);
    expect(isOurMark(REDIRECT_DOMAIN)).toBe(true);
    expect(isOurMark("photoji.everyone.camera", ["photoji.com", "photoji.everyone.camera"])).toBe(true);
  });

  it("takes nothing unmarked, even while no old hostname is set", () => {
    for (const mark of [undefined, null, "", 0, {}, "undefined"]) expect(isOurMark(mark, ["photoji.com", ""])).toBe(false);
  });

  it("takes no hostname that only looks like ours", () => {
    for (const mark of [OTHER_SITE, "photoji.com.evil.example", "www.photoji.com", "PHOTOJI.COM"]) expect(isOurMark(mark, ["photoji.com", ""])).toBe(false);
  });
});

describe("a payment made on another site that shares our Stripe account", () => {
  it.each(["checkout.session.completed", "checkout.session.async_payment_succeeded"])("upgrades nothing and refunds nothing on %s", async (type) => {
    const calls = stubStripe();
    const email = `other-${type}@example.com`;
    const { id } = await addEvent(email);
    for (const [i, site] of STRANGERS.entries()) {
      const mark = markedAs(site);
      const theirEvent = mark(eventSession(`other_event_${type}_${i}`, id));
      const theirMissingEvent = mark(eventSession(`other_gone_${type}_${i}`, 987_654));
      const theirPack = mark(packSession(`other_pack_${type}_${i}`, email));
      const theirUnreadable = { ...theirPack, metadata: { ...theirPack.metadata, events: "7000" } };
      for (const session of [theirEvent, theirMissingEvent, theirPack, theirUnreadable]) expect(await sendWebhook(checkoutDone(session, type)), String(site)).toBe(204);
    }
    expect(await planOf(id)).toBe("free");
    expect(await creditsOf(email)).toEqual([]);
    expect(calls).toEqual([]);
    expect(logs.error).not.toHaveBeenCalled();
  });

  it("ignores what the older app sends for its own event 5 and its own packs", async () => {
    const calls = stubStripe();
    const email = "older-app@example.com";
    const { id } = await addEvent(email);
    const theirs = { amount_total: 249, currency: "usd", payment_status: "paid", payment_intent: "pi_older" };
    expect(await sendWebhook(checkoutDone({ ...theirs, id: "cs_older_event", metadata: { event_id: String(id), plan: "guests_25" } }))).toBe(204);
    expect(await sendWebhook(checkoutDone({ ...theirs, id: "cs_older_pack", amount_total: 6550, metadata: { kind: "sized_pack", host_email: email, events: "5", plan: "guests_500" } }))).toBe(204);
    expect(await planOf(id)).toBe("free");
    expect(await creditsOf(email)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("changes nothing on charge.refunded, and asks Stripe nothing", async () => {
    const theirs = markedAs(undefined)(eventSession("other_refund", 1));
    const calls = stubStripe({ sessions: [theirs as ReturnType<typeof eventSession>] });
    const { id } = await addEvent("other-refund@example.com", { plan: "paid" });
    expect(await sendWebhook(chargeRefunded("other_refund", { metadata: {} }))).toBe(204);
    expect(await sendWebhook(chargeRefunded("other_refund", { metadata: { site: OTHER_SITE } }))).toBe(204);
    expect(await planOf(id)).toBe("paid");
    expect(calls).toEqual([]);
  });

  it("changes nothing on charge.dispute.closed, after asking Stripe whose Checkout it was", async () => {
    const email = "other-dispute@example.com";
    const theirEvent = markedAs(OTHER_SITE)(eventSession("other_dispute", 1)) as ReturnType<typeof eventSession>;
    const theirPack = markedAs(undefined)(packSession("other_dispute_pack", email)) as ReturnType<typeof packSession>;
    const calls = stubStripe({ sessions: [theirEvent, theirPack] });
    const { id } = await addEvent(email, { plan: "paid" });
    for (const name of ["other_dispute", "other_dispute_pack", "not_a_checkout"]) expect(await sendWebhook(disputeClosed(name))).toBe(204);
    expect(await planOf(id)).toBe("paid");
    expect(calls.map(({ method, path, sent }) => [method, path, sent.payment_intent])).toEqual(["other_dispute", "other_dispute_pack", "not_a_checkout"].map((name) => ["GET", "/v1/checkout/sessions", `pi_${name}`]));
    expect(refundsIn(calls)).toEqual([]);
  });

  it("asks to hear of a dispute again when Stripe can't say whose it was", async () => {
    stubStripe({ lookup: () => Response.json({}, { status: 500 }) });
    expect(await sendWebhook(disputeClosed("lookup_down"))).toBe(500);
  });
});

describe("a payment made on this site", () => {
  it("is marked on the Checkout Session and on the payment behind it, for an event and a pack", async () => {
    const calls = stubStripe();
    const email = "marked@example.com";
    const cookie = await signIn(email);
    const { id } = await addEvent(email);
    expect((await post(`/host/events/${id}/upgrade`, cookie)).status).toBe(303);
    expect((await post("/host/packs", cookie, { events: "5" })).status).toBe(303);
    expect(calls).toHaveLength(2);
    for (const { sent } of calls) {
      expect(sent["metadata[site]"]).toBe(OUR_SITE);
      expect(sent["payment_intent_data[metadata][site]"]).toBe(OUR_SITE);
    }
    expect(calls[0]!.sent).toMatchObject({ "metadata[kind]": "photo_event", "metadata[event_id]": String(id) });
    expect(calls[1]!.sent).toMatchObject({ "metadata[kind]": "event_pack", "metadata[events]": "5", "metadata[host_email]": email });
  });

  it("still counts when it was opened on the old address just before a move", async () => {
    stubStripe();
    const { id } = await addEvent("before-move@example.com");
    expect(await sendWebhook(checkoutDone(eventSession("before_move", id, { metadata: { site: REDIRECT_DOMAIN } })))).toBe(204);
    expect(await planOf(id)).toBe("paid");
  });

  it("can still be refunded or disputed after a move that kept no old address, because we recorded it", async () => {
    const calls = stubStripe();
    const refunded = await addEvent("moved-refund@example.com");
    const disputed = await addEvent("moved-dispute@example.com");
    await sendWebhook(checkoutDone(eventSession("moved_refund", refunded.id)));
    await sendWebhook(checkoutDone(eventSession("moved_dispute", disputed.id)));
    expect(await sendWebhook(chargeRefunded("moved_refund", { metadata: { site: "long-gone.example" } }))).toBe(204);
    expect(await sendWebhook(disputeClosed("moved_dispute"))).toBe(204);
    expect(await planOf(refunded.id)).toBe("free");
    expect(await planOf(disputed.id)).toBe("free");
    expect(calls).toEqual([]);
  });

  it("is sent again when we can't read what it bought", async () => {
    stubStripe();
    const odd = eventSession("odd", 1);
    for (const session of [
      { ...odd, metadata: { site: OUR_SITE } },
      { ...odd, metadata: { ...odd.metadata, kind: "something_new" } },
      { ...odd, metadata: { ...odd.metadata, event_id: "5x" } },
      { ...odd, currency: "jpy" },
      { ...odd, amount_total: null },
      packSession("odd_pack", "odd@example.com", { metadata: { events: "2" } }),
      packSession("odd_email", "not an email"),
    ]) {
      expect(await sendWebhook(checkoutDone(session)), JSON.stringify(session)).toBe(500);
    }
    expect(logs.error).toHaveBeenCalledWith("payment cs_odd was made here, but this version can't read what it bought, so Stripe will send it again");
  });
});
