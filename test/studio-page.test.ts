import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plans } from "../src/features/plans";
import { addEvent, quiet, sendWebhook } from "./stripe-events";
import { clearStudios, DAY, FakeStripe, moveTime, says, startStudio, studioOf, visit } from "./studio-stripe";

const PAGE = "/host/studio";

let stripe: FakeStripe;
let logs: ReturnType<typeof quiet>;

beforeEach(async () => {
  await clearStudios();
  stripe = new FakeStripe();
  logs = quiet();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await clearStudios();
});

const pageFor = async (email: string) => (await visit(PAGE, email)).text();
const dayOf = (time: number) => {
  const shown = new Date(time);
  return `${shown.getUTCDate()} ${shown.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;
};

describe("the Studio page", () => {
  it("shows a running plan's next payment, and no offer to buy it again", async () => {
    const subscription = await startStudio(stripe, "runs", "runs@example.com");
    const page = await pageFor("runs@example.com");
    expect(page).toContain("You’re on the monthly plan");
    expect(page).toContain(`Your next payment is on`);
    expect(page).toContain(dayOf(subscription.periodEnd));
    expect(page).toContain(`href="${PAGE}/manage"`);
    expect(page).not.toContain('id="studio-offer"');
  });

  it("shows a cancelled plan's last day", async () => {
    const subscription = await startStudio(stripe, "lastday", "lastday@example.com");
    subscription.cancelAt = subscription.periodEnd;
    await sendWebhook(says.changed(subscription));
    const page = await pageFor("lastday@example.com");
    expect(page).toContain('id="studio-ending"');
    expect(page).toContain(dayOf(subscription.periodEnd));
    expect(page).not.toContain('id="studio-offer"');
  });

  it("shows how long a host has to fix a failed payment", async () => {
    const subscription = await startStudio(stripe, "fix", "fix@example.com");
    const stops = subscription.periodEnd + 14 * DAY;
    moveTime(30 * DAY + 1000);
    stripe.renew(subscription, 2, "open");
    subscription.status = "past_due";
    await sendWebhook(says.invoice("payment_failed", subscription));
    const page = await pageFor("fix@example.com");
    expect(page).toContain('id="studio-late"');
    expect(page).toContain(dayOf(stops));
    expect(page).toContain("Update your card</a>");
    expect(page).not.toContain("Refund and end the plan");
  });

  it("lists when each event goes once the plan has ended, and offers it again", async () => {
    const email = "listing@example.com";
    const { id } = await addEvent(email, { name: "Mia <3 Jo" });
    await addEvent("neighbour@example.com", { name: "Next door" });
    const subscription = await startStudio(stripe, "listing", email);
    stripe.end(subscription);
    await sendWebhook(says.deleted(subscription));
    const page = await pageFor(email);
    const expiresAt = await env.DB.prepare("SELECT expires_at FROM events WHERE id = ?").bind(id).first<number>("expires_at");
    expect(page).toContain('id="studio-ended"');
    expect(page).toContain("You cancelled it");
    expect(page).toContain(`href="/host/events/${id}">Mia &#60;3 Jo</a>`);
    expect(page).toContain(dayOf(expiresAt!));
    expect(page).not.toContain("Next door");
    expect(page).toContain('id="studio-offer"');
  });

  it("is where a visitor lands after signing in for it, and no address like it is", async () => {
    const signIn = async (next: string) => (await visit(`/login?next=${encodeURIComponent(next)}`, null)).text();
    const page = await signIn(PAGE);
    expect(page).toContain("Sign in to see the monthly plan.");
    expect(page).toContain(`name="next" value="${PAGE}"`);
    for (const next of [`${PAGE}/refund`, `${PAGE}//example.net`, `/${PAGE}`, `${PAGE}?checkout=done`]) expect(await signIn(next), next).not.toContain('name="next"');
  });

  it("checks a few studios at a time, so one run never asks Stripe for too much", async () => {
    for (let made = 0; made < 7; made++) await startStudio(stripe, `queue${made}`, `queue${made}@example.com`);
    moveTime(30 * DAY + 5000);
    const before = stripe.calls.length;
    await plans.everyFiveMinutes!(env);
    expect(stripe.calls.length - before).toBe(5);
    await plans.everyFiveMinutes!(env);
    expect(stripe.calls.length - before).toBe(7);
  });

  it("is linked from the host's events while it is on sale", async () => {
    expect(await (await visit("/host", "linked@example.com")).text()).toContain(`href="${PAGE}">Monthly plan</a>`);
  });
});

describe("when something goes wrong", () => {
  it("answers 500 for an answer from Stripe it can't read, and changes nothing", async () => {
    const subscription = await startStudio(stripe, "odd", "odd@example.com");
    const before = await studioOf("odd@example.com");
    subscription.customer = "";
    expect(await sendWebhook(says.changed(subscription))).toBe(500);
    expect(await studioOf("odd@example.com")).toEqual(before);
    expect(logs.error).toHaveBeenCalledWith(expect.stringContaining("an answer this version can't read"));
  });

  it("answers 500 when Stripe doesn't answer at all", async () => {
    const subscription = await startStudio(stripe, "cut", "cut@example.com");
    stripe.beforeAnswer = () => Promise.reject(new Error("network down"));
    expect(await sendWebhook(says.changed(subscription))).toBe(500);
    expect(logs.error).toHaveBeenCalledWith("studio subscription lookup failed: network down");
  });

  it("asks for the message again when the studio never stops changing", async () => {
    const subscription = await startStudio(stripe, "busy", "busy@example.com");
    stripe.beforeAnswer = async () => void (await env.DB.prepare("UPDATE studios SET version = version + 1 WHERE email = 'busy@example.com'").run());
    expect(await sendWebhook(says.changed(subscription))).toBe(500);
    expect(logs.error).toHaveBeenCalledWith(expect.stringContaining("kept changing"));
  });

  it("asks the host to try again when another tab's payment page never opens", async () => {
    vi.spyOn(scheduler, "wait").mockResolvedValue(undefined);
    await visit(PAGE, "halfway@example.com", { method: "POST" });
    await env.DB.prepare("UPDATE studio_checkouts SET session_id = NULL, url = NULL").run();
    const response = await visit(PAGE, "halfway@example.com", { method: "POST" });
    expect(response.status).toBe(502);
    expect(stripe.callsTo("POST", "/v1/checkout/sessions")).toHaveLength(1);
    moveTime(5 * 60_000 + 1000);
    await plans.everyFiveMinutes!(env);
    expect((await visit(PAGE, "halfway@example.com", { method: "POST" })).status).toBe(303);
  });

  it("still takes Stripe's message when the email about it can't be worked out", async () => {
    const subscription = await startStudio(stripe, "wordless", "wordless@example.com");
    await env.DB.prepare("UPDATE studios SET email_until = 'soon'").run();
    expect(await sendWebhook(says.changed(subscription))).toBe(204);
    expect(logs.error).toHaveBeenCalledWith(expect.stringMatching(/^the email about studio \d+ was not sent/));
  });

  it("asks the host to try again when Stripe can't say whether an open page was paid", async () => {
    await visit(PAGE, "unsure@example.com", { method: "POST" });
    stripe.failing.add("GET /v1/checkout/sessions/");
    expect((await visit(PAGE, "unsure@example.com", { method: "POST" })).status).toBe(502);
    expect(stripe.callsTo("POST", "/v1/checkout/sessions")).toHaveLength(1);
  });

  it("checks the other studios when one row can't be read", async () => {
    const [broken, fine] = [await startStudio(stripe, "torn", "torn@example.com"), await startStudio(stripe, "whole", "whole@example.com")];
    await env.DB.prepare("UPDATE studios SET paid_until = 'soon' WHERE subscription_id = ?").bind(broken.id).run();
    moveTime(30 * DAY + 2000);
    stripe.renew(fine, 2);
    await plans.everyFiveMinutes!(env);
    expect(logs.error).toHaveBeenCalledWith(expect.stringContaining("studio check failed: A studio row has no number in paid_until"));
    expect(await studioOf("whole@example.com")).toMatchObject({ paid_until: fine.periodEnd });
    expect(await sendWebhook(says.changed(broken))).toBe(500);
  });
});
