import { singleLine } from "./lead";

export const BUSINESS_NAME_MAX = 60;

export type Booking = { kind: "shown"; name: string } | { kind: "hidden"; name: string | null };

export function bookingOf({ booking_name, booking_shown }: { booking_name: string | null; booking_shown: number }): Booking {
  const isShown = booking_shown === 1 && booking_name !== null;
  return isShown ? { kind: "shown", name: booking_name } : { kind: "hidden", name: booking_name };
}

export type BookingChoice = { kind: "show"; name: string } | { kind: "hide" };
export type ParsedChoice = BookingChoice | { kind: "refused"; error: string };

export function parseChoice(form: FormData): ParsedChoice {
  if (form.get("show") === "0") return { kind: "hide" };
  const name = singleLine(form.get("booking_name"));
  if (name === "") return { kind: "refused", error: "Type your business name first." };
  if (name.length > BUSINESS_NAME_MAX) return { kind: "refused", error: `Your business name must be ${BUSINESS_NAME_MAX} characters or fewer.` };
  return { kind: "show", name };
}
