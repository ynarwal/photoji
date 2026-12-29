import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PACK_COUNTS, packCost } from "../src/features/plans/packs";
import { packMetadata, parseFullRefund } from "../src/features/plans/stripe";
import { addEvent, chargeRefunded, checkoutDone, creditsOf, disputeClosed, OUR_SITE, packSession, pageText, planOf, post, quiet, refundsIn, sendWebhook, signIn, stubStripe } from "./stripe-events";

let logs: ReturnType<typeof quiet>;
beforeEach(() => {
  logs = quiet();
});
afterEach(() => vi.restoreAllMocks());

const buyer = (name: string) => `pack-webhook-${name}@example.com`;

describe("a pack that is paid for", () => {
  it.each(PACK_COUNTS)("adds %i paid events, once, however often Stripe reports it", async (events) => {
    const calls = stubStripe();
    const email = buyer(`count-${events}`);
    const paid = checkoutDone(packSession(`count_${events}`, email, { amount: packCost(events, "usd").total, metadata: packMetadata(events, email) }));
    expect(await Promise.all([sendWebhook(paid), sendWebhook(paid)])).toEqual([204, 204]);
    expect(await sendWebhook(paid)).toBe(204);
    const credits = await creditsOf(email);
    expect(credits).toHaveLength(events);
    expect(new Set(credits.map(({ plan }) => plan))).toEqual(new Set(["paid"]));
    expect(calls).toEqual([]);
  });

  it.each<[string, Parameters<typeof packSession>[2]]>([
    ["a count that isn't sold", { metadata: { events: "11" } }],
    ["a count written another way", { metadata: { events: "5.0" } }],
    ["no count", { metadata: { events: "" } }],
    ["nobody's email", { metadata: { host_email: "someone" } }],
    ["another kind", { metadata: { kind: "sized_pack" } }],
    ["a currency we don't sell in", { currency: "chf" }],
    ["part of a cent", { amount: 5415.5 }],
  ])("is sent again when it has %s, and logged", async (name, change) => {
    const email = buyer("unread");
    const sessionName = `unread_${name.replaceAll(" ", "_")}`;
    expect(await sendWebhook(checkoutDone(packSession(sessionName, email, change)))).toBe(500);
    expect(await creditsOf(email)).toEqual([]);
    expect(logs.error).toHaveBeenCalledWith(expect.stringContaining(`cs_${sessionName}`));
  });
});

describe.each([["refunded", chargeRefunded], ["lost to a dispute", disputeClosed]])("a pack %s at Stripe", (how, takenBack) => {
  const slug = how.split(" ")[0]!;

  it("loses its unused events, once, and a late repeat of the purchase adds none back", async () => {
    const calls = stubStripe();
    const email = buyer(`${slug}-unused`);
    const cookie = await signIn(email);
    const { id } = await addEvent(email);
    const paid = checkoutDone(packSession(`${slug}_unused`, email));
    await sendWebhook(paid);
    expect(await pageText("/host", cookie)).toContain("5 prepaid events left");
    expect(await pageText(`/host/events/${id}`, cookie)).toContain("/use-prepaid");
    for (const body of [takenBack(`${slug}_unused`), takenBack(`${slug}_unused`), paid]) expect(await sendWebhook(body)).toBe(204);
    expect(await creditsOf(email)).toEqual([]);
    expect(await pageText("/host", cookie)).not.toMatch(/prepaid events? left/);
    expect(await pageText(`/host/events/${id}`, cookie)).not.toContain("/use-prepaid");
    expect(refundsIn(calls)).toEqual([]);
  });

  it("keeps the event it was used on, and the photographer's other packs", async () => {
    stubStripe();
    const email = buyer(`${slug}-used`);
    const cookie = await signIn(email);
    const { id } = await addEvent(email);
    await sendWebhook(checkoutDone(packSession(`${slug}_used`, email)));
    expect((await post(`/host/events/${id}/use-prepaid`, cookie)).status).toBe(303);
    await sendWebhook(checkoutDone(packSession(`${slug}_other`, email)));
    expect(await sendWebhook(takenBack(`${slug}_used`))).toBe(204);
    const credits = await creditsOf(email);
    expect(credits.filter((credit) => credit.stripe_session_id === `cs_${slug}_used`)).toEqual([{ stripe_session_id: `cs_${slug}_used`, plan: "paid", event_id: id }]);
    expect(credits.filter((credit) => credit.stripe_session_id === `cs_${slug}_other`)).toHaveLength(5);
    expect(await planOf(id)).toBe("paid");
  });
});

describe("a refund that doesn't name a pack we know", () => {
  it("leaves the events alone when only part was given back", async () => {
    stubStripe();
    const email = buyer("partial");
    await sendWebhook(checkoutDone(packSession("pack_partial", email)));
    expect(await sendWebhook(chargeRefunded("pack_partial", { isFull: false }))).toBe(204);
    expect(await creditsOf(email)).toHaveLength(5);
  });

  it("is looked up at Stripe, and sent again when Stripe can't say", async () => {
    const calls = stubStripe({ lookup: () => Response.json({}, { status: 500 }) });
    expect(await sendWebhook(chargeRefunded("pack_unknown"))).toBe(500);
    expect(calls).toEqual([{ method: "GET", path: "/v1/checkout/sessions", sent: { payment_intent: "pi_pack_unknown", limit: "1" } }]);
    stubStripe({ lookup: () => { throw new Error("network down"); } });
    expect(await sendWebhook(chargeRefunded("pack_unknown"))).toBe(500);
  });
});

it("reads only a payment given back in full as a refund", () => {
  const charge = { payment_intent: "pi_1", refunded: true, metadata: { site: OUR_SITE } };
  const event = (type: string, object: object) => JSON.stringify({ type, data: { object } });
  expect(parseFullRefund(event("charge.refunded", charge))).toEqual({ paymentIntent: "pi_1", mayBeOurs: true, by: "refund" });
  expect(parseFullRefund(event("charge.refunded", { ...charge, metadata: {} }))).toEqual({ paymentIntent: "pi_1", mayBeOurs: false, by: "refund" });
  expect(parseFullRefund(event("charge.refunded", { ...charge, refunded: false }))).toBeNull();
  expect(parseFullRefund(event("charge.updated", charge))).toBeNull();
  expect(parseFullRefund(event("charge.dispute.closed", { payment_intent: "pi_1", status: "lost" }))).toEqual({ paymentIntent: "pi_1", mayBeOurs: true, by: "dispute" });
  for (const status of ["won", "needs_response", "warning_closed"]) expect(parseFullRefund(event("charge.dispute.closed", { payment_intent: "pi_1", status }))).toBeNull();
  expect(parseFullRefund(event("charge.dispute.created", { payment_intent: "pi_1", status: "lost" }))).toBeNull();
  expect(parseFullRefund("not json")).toBeNull();
});
