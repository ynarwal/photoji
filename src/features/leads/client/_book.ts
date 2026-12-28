import type { LeadField, LeadRefusal } from "../lead";

export type BookAnswer = { kind: "sent" } | { kind: "refused"; refusal: LeadRefusal };

const FIELDS: LeadField[] = ["name", "contact", "message"];

function refused(error: string, field: LeadField | null = null): BookAnswer {
  return { kind: "refused", refusal: { field, error } };
}

export function readAnswer(status: number | null, body: unknown): BookAnswer {
  if (status === null) return refused("Couldn’t send it. Check your signal and try again.");
  if (status === 204) return { kind: "sent" };
  const hasReason = typeof body === "object" && body !== null && "error" in body && typeof body.error === "string";
  if (!hasReason) return refused("Couldn’t send it. Reload the page and try again.");
  const named = "field" in body ? body.field : null;
  return refused(String(body.error), FIELDS.find((field) => field === named) ?? null);
}
