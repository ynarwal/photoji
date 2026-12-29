import { Hono } from "hono";
import { eventGate } from "../../core/access";
import { EVENT_BASE_PATH, HOST_EVENT_BASE_PATH, type AppEnv } from "../../core/feature";
import { backToHostPage, hostPagePath } from "../../core/host-pages";
import { ownedEventGate, type OwnedEvent } from "../../core/host-session";
import { badRequest, notFound } from "../../core/html";
import type { OpenEvent } from "../../core/queries";
import { parseChoice } from "./booking";
import { parseLead, type LeadRefusal } from "./lead";
import { emailNewLead, LEADS_ANCHOR } from "./lead-email";
import { claimLead, deleteLead, saveBooking, saveLead, takesLeads } from "./queries";

export const routes = new Hono<AppEnv>();

routes.post(`${EVENT_BASE_PATH}/book`, eventGate(), (c) => receiveLead(c.req.raw, c.env, c.executionCtx, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/booking`, ownedEventGate(), (c) => setBooking(c.req.raw, c.env, c.var.event));
routes.post(`${HOST_EVENT_BASE_PATH}/leads/:leadId{[0-9]+}/delete`, ownedEventGate(), (c) => removeLead(c.env, c.var.event, Number(c.req.param("leadId"))));

function sentForm(body: Request): Promise<FormData> {
  return body.formData().catch(() => new FormData());
}

function refused(refusal: LeadRefusal, status: number): Response {
  return Response.json(refusal, { status });
}

async function receiveLead(request: Request, env: Env, ctx: Pick<ExecutionContext, "waitUntil">, event: OpenEvent): Promise<Response> {
  if (!(await takesLeads(env, event.id))) return refused({ field: null, error: "This gallery isn’t taking booking requests any more." }, 404);
  const parsed = parseLead(await sentForm(request));
  if (parsed.kind === "refused") return refused(parsed.refusal, 400);
  const now = Date.now();
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (!(await claimLead(env, event.id, ip, now))) return refused({ field: null, error: "Too many booking requests have come from this gallery today. Yours wasn’t sent, so please try again later." }, 429);
  const leadId = await saveLead(env, event.id, parsed.lead, now);
  ctx.waitUntil(emailNewLead(env, leadId));
  return new Response(null, { status: 204 });
}

async function setBooking(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const choice = parseChoice(await sentForm(request), event.brand?.name);
  if (choice.kind === "refused") return badRequest(choice.error);
  await saveBooking(env, event.id, choice);
  return backToHostPage(request, event.id);
}

async function removeLead(env: Env, event: OwnedEvent, leadId: number): Promise<Response> {
  const wasDeleted = await deleteLead(env, event.id, leadId);
  if (!wasDeleted) return notFound();
  return new Response(null, { status: 303, headers: { location: `${hostPagePath(event.id, "share")}#${LEADS_ANCHOR}` } });
}
