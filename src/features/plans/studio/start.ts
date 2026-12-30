import { STUDIO_PATH } from "../../../core/studio-sale";
import { toCheckout, type WayBack } from "../checkout-form";
import type { Currency } from "../prices";
import { settleAll } from "./queries";
import { startStudioCheckout } from "./sync";

type Buyer = { email: string; currency: Currency };
export type PlanTrip = { paid: string; cancelled: string; alreadyRunning: string; failed: WayBack };

function seeOther(location: string): Response {
  return new Response(null, { status: 303, headers: { location } });
}

export async function goToPlanCheckout(request: Request, env: Env, { email, currency }: Buyer, { paid, cancelled, alreadyRunning, failed }: PlanTrip): Promise<Response> {
  const { origin } = new URL(request.url);
  const start = await startStudioCheckout(env, { email, currency, paidUrl: origin + paid, backUrl: origin + cancelled });
  if (start.kind === "pay") return toCheckout(start.url, failed);
  if (start.kind === "failed") return toCheckout(null, failed);
  if (start.kind === "confirming") return seeOther(paid);
  if (start.kind === "closing") return seeOther(STUDIO_PATH);
  await settleAll(env, Date.now());
  return seeOther(alreadyRunning);
}
