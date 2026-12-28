import { GUEST_NAME_MAX } from "../../core/event";

export const CONTACT_MAX = 254;
export const MESSAGE_MAX = 1000;
const PHONE_DIGITS_MIN = 6;
const PHONE_DIGITS_MAX = 15;

const ADDRESS_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const PHONE_PATTERN = /^\+?[\d\s()./-]+$/;
const HIDDEN_CHARACTERS = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu;

export type Contact = { kind: "email"; address: string } | { kind: "phone"; number: string };
export type NewLead = { name: string; contact: Contact; message: string | null };
export type Lead = NewLead & { id: number; createdAt: number; isEmailed: boolean };

export type LeadField = "name" | "contact" | "message";
export type LeadRefusal = { field: LeadField | null; error: string };
export type ParsedLead = { kind: "lead"; lead: NewLead } | { kind: "refused"; refusal: LeadRefusal };

export function singleLine(value: unknown): string {
  return typeof value === "string" ? value.replace(HIDDEN_CHARACTERS, " ").replace(/\s+/g, " ").trim() : "";
}

function manyLines(value: unknown): string {
  if (typeof value !== "string") return "";
  const lines = value.split(/\r\n|\r|\n/).map(singleLine);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function parseContact(text: string): Contact | null {
  if (text.length > CONTACT_MAX) return null;
  if (ADDRESS_PATTERN.test(text)) return { kind: "email", address: text };
  const digits = text.replace(/\D/g, "").length;
  const isPhone = PHONE_PATTERN.test(text) && digits >= PHONE_DIGITS_MIN && digits <= PHONE_DIGITS_MAX;
  return isPhone ? { kind: "phone", number: text } : null;
}

export function parseLead(form: FormData): ParsedLead {
  const refuse = (field: LeadField, error: string): ParsedLead => ({ kind: "refused", refusal: { field, error } });
  const name = singleLine(form.get("name"));
  if (name === "") return refuse("name", "Type your name.");
  if (name.length > GUEST_NAME_MAX) return refuse("name", `Your name must be ${GUEST_NAME_MAX} characters or fewer.`);
  const typedContact = singleLine(form.get("contact"));
  if (typedContact === "") return refuse("contact", "Add an email address or phone number, so they can reach you.");
  const contact = parseContact(typedContact);
  if (contact === null) return refuse("contact", "That doesn’t look like an email address or phone number.");
  const message = manyLines(form.get("message"));
  if (message.length > MESSAGE_MAX) return refuse("message", `Your message must be ${MESSAGE_MAX.toLocaleString("en")} characters or fewer.`);
  return { kind: "lead", lead: { name, contact, message: message || null } };
}

export function contactText(contact: Contact): string {
  return contact.kind === "email" ? contact.address : contact.number;
}

export function contactLink(contact: Contact): string {
  if (contact.kind === "phone") return `tel:${contact.number.replace(/[^\d+]/g, "")}`;
  const at = contact.address.lastIndexOf("@");
  return `mailto:${encodeURIComponent(contact.address.slice(0, at))}@${contact.address.slice(at + 1)}`;
}
