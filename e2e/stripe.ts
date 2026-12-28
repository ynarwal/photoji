import { createHmac } from "node:crypto";
import { BASE_URL, STRIPE_WEBHOOK_SECRET } from "./worker";

// Sends a webhook signed the way Stripe signs it, and says how the app answered.
export async function sendStripeEvent(event: object): Promise<number> {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", STRIPE_WEBHOOK_SECRET).update(`${timestamp}.${body}`).digest("hex");
  return (await fetch(`${BASE_URL}/stripe/webhook`, { method: "POST", headers: { "stripe-signature": `t=${timestamp},v1=${signature}` }, body })).status;
}

// Every payment made here carries the site's hostname, since other sites can share the Stripe account.
const OUR_SITE = "localhost";

function paidCheckout(name: string, amount: number, metadata: Record<string, string>): object {
  const session = { id: `cs_${name}`, payment_intent: `pi_${name}`, amount_total: amount, currency: "usd", payment_status: "paid", metadata: { ...metadata, site: OUR_SITE } };
  return { type: "checkout.session.completed", data: { object: session } };
}

export function eventPaid(name: string, eventId: number): object {
  return paidCheckout(name, 1900, { kind: "photo_event", event_id: String(eventId) });
}

export function packPaid(name: string, hostEmail: string, events: number, amount: number): object {
  return paidCheckout(name, amount, { kind: "event_pack", host_email: hostEmail, events: String(events) });
}

export function fullyRefunded(name: string): object {
  return { type: "charge.refunded", data: { object: { id: `ch_${name}`, object: "charge", payment_intent: `pi_${name}`, refunded: true, metadata: { site: OUR_SITE } } } };
}
