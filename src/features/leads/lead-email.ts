import { emailBody, emailCompany } from "../../core/email";
import { findEmailCover } from "../../core/email-cover/queries";
import { sendHostEmail } from "../../core/host-email";
import { SHARE_ORIGIN } from "../../core/html";
import { contactText, type Contact } from "./lead";
import { findLeadsToRetry, findUnsentLead, markEmailed, type LeadToEmail } from "./queries";

export const LEADS_ANCHOR = "leads";

const CONTACT_LABELS: Record<Contact["kind"], string> = { email: "Email", phone: "Phone" };
const HOW_TO_ANSWER: Record<Contact["kind"], string> = {
  email: "Reply to this email to write back to them.",
  phone: "They left a phone number, so call or text them. A reply to this email won’t reach them.",
};

function withoutLinks(text: string): string {
  return text.replace(/([.:])(?=\S)/g, "$1\u200b");
}

async function emailLead(env: Env, lead: LeadToEmail, now: number): Promise<void> {
  const { id, eventId, eventName, name, contact, message } = lead;
  const messageLines = message === null ? [] : ["Message:", ...message.split(/\n+/).map(withoutLinks)];
  const isSent = await sendHostEmail(env, "lead", eventId, {
    subject: `Someone wants to book you: ${eventName}`,
    ...(contact.kind === "email" ? { reply_to: contact.address } : {}),
    ...emailBody({
      preheader: "Their name and how to reach them are inside.",
      eventName,
      company: emailCompany(lead),
      cover: await findEmailCover(env, eventId, now),
      paragraphs: [
        `A guest at "${eventName}" used your Book button.`,
        `Name: ${withoutLinks(name)}`,
        `${CONTACT_LABELS[contact.kind]}: ${contactText(contact)}`,
        ...messageLines,
        HOW_TO_ANSWER[contact.kind],
        "A guest typed these details and we haven’t checked them, so be careful with web addresses and requests for money.",
      ],
      button: { label: "See your booking requests", url: `${SHARE_ORIGIN}/host/events/${eventId}#${LEADS_ANCHOR}` },
    }),
  });
  if (isSent) await markEmailed(env, id, now);
}

function logFailure(error: unknown): void {
  console.error(`emailing a booking request failed: ${error instanceof Error ? error.message : "unknown error"}`);
}

export async function emailNewLead(env: Env, leadId: number, now = Date.now()): Promise<void> {
  try {
    const lead = await findUnsentLead(env, leadId);
    if (lead) await emailLead(env, lead, now);
  } catch (error) {
    logFailure(error);
  }
}

export async function emailWaitingLeads(env: Env, now = Date.now()): Promise<void> {
  for (const leadId of await findLeadsToRetry(env, now)) await emailNewLead(env, leadId, now);
}
