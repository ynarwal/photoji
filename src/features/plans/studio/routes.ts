import { Hono, type Context } from "hono";
import type { AppEnv } from "../../../core/feature";
import { sessionEmail } from "../../../core/host-session";
import { badRequest, keepOutOfCache, notFound, requestCountry } from "../../../core/html";
import { checkoutCurrency, portalFailed, readForm, refundFailed, toCheckout, unknownCurrency } from "../checkout-form";
import { currencyFor, REFUND_DAYS } from "../prices";
import { refundPayment } from "../stripe";
import { isStudioOn, STUDIO_PATH } from "./flag";
import { studioPage } from "./page";
import { findCheckoutOf, findRefundableMonth, findStudioEvents, findStudioOf, hadRefund, hasSubscription } from "./queries";
import { isRunning } from "./state";
import { openCustomerPage } from "./stripe";
import { findUsedBytes } from "./storage/queries";
import { applyStudioRefund, startStudioCheckout } from "./sync";

const BACK_TO_STUDIO = { path: STUDIO_PATH, label: "Back to your Studio plan" };

export const routes = new Hono<AppEnv>();

type Host = { request: Request; env: Env; email: string; isOnSale: boolean };

function forHost(handle: (host: Host) => Promise<Response>) {
  return async (c: Context<AppEnv>): Promise<Response> => {
    const request = c.req.raw;
    const email = await sessionEmail(request, c.env);
    const isOnSale = isStudioOn(c.env);
    const mayOpen = isOnSale || (email !== null && (await hasSubscription(c.env, email)));
    if (!mayOpen) return notFound();
    if (email) return handle({ request, env: c.env, email, isOnSale });
    return Response.redirect(new URL(`/login?next=${encodeURIComponent(STUDIO_PATH)}`, request.url).href, 302);
  };
}

routes.get(STUDIO_PATH, forHost(showStudio));
routes.post(STUDIO_PATH, (c) => (isStudioOn(c.env) ? forHost(startPlan)(c) : notFound()));
routes.get(`${STUDIO_PATH}/manage`, forHost(managePlan));
routes.post(`${STUDIO_PATH}/refund`, forHost(refundFirstMonth));

function seeOther(location: string): Response {
  return new Response(null, { status: 303, headers: { location } });
}

async function showStudio({ request, env, email, isOnSale }: Host): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const now = Date.now();
  const studio = await findStudioOf(env, email);
  const [checkout, events, usedBytes, refundable, wasRefunded] = await Promise.all([
    studio ? findCheckoutOf(env, studio.id) : null,
    studio ? findStudioEvents(env, studio.id, now) : [],
    studio && isRunning(studio) ? findUsedBytes(env, studio.id, now) : 0,
    findRefundableMonth(env, email, now),
    hadRefund(env, email),
  ]);
  const isConfirming = checkout !== null && params.get("checkout") === "done";
  const page = await studioPage({
    email,
    currency: currencyFor(requestCountry(request)),
    studio,
    events,
    usedBytes,
    refundable,
    hadRefund: wasRefunded,
    isConfirming,
    isRefunded: params.has("refunded"),
    isOnSale,
  });
  keepOutOfCache(page);
  return page;
}

async function startPlan({ request, env, email }: Host): Promise<Response> {
  const currency = checkoutCurrency(await readForm(request), request);
  if (!currency) return unknownCurrency();
  const start = await startStudioCheckout(env, { email, currency, pageUrl: `${new URL(request.url).origin}${STUDIO_PATH}` });
  if (start.kind === "pay") return toCheckout(start.url, BACK_TO_STUDIO);
  if (start.kind === "failed") return toCheckout(null, BACK_TO_STUDIO);
  return seeOther(start.kind === "confirming" ? `${STUDIO_PATH}?checkout=done` : STUDIO_PATH);
}

async function managePlan({ request, env, email }: Host): Promise<Response> {
  const studio = await findStudioOf(env, email);
  if (!studio || studio.state === "none") return seeOther(STUDIO_PATH);
  const customerPage = await openCustomerPage(env, studio.customerId, `${new URL(request.url).origin}${STUDIO_PATH}`);
  return customerPage === null ? portalFailed(BACK_TO_STUDIO) : seeOther(customerPage);
}

async function refundFirstMonth({ env, email }: Host): Promise<Response> {
  const month = await findRefundableMonth(env, email, Date.now());
  if (!month) return badRequest(`This payment can’t be refunded. Only your first payment is, once, within ${REFUND_DAYS} days of making it.`);
  if (!(await refundPayment(env, month.paymentIntent))) {
    const studio = await findStudioOf(env, email);
    const isStillOn = studio !== null && isRunning(studio);
    return refundFailed("your payment", isStillOn ? "Your Studio plan is still on." : "Nothing has changed.", BACK_TO_STUDIO);
  }
  await applyStudioRefund(env, month.paymentIntent, "refund");
  return seeOther(`${STUDIO_PATH}?refunded`);
}
