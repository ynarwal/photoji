import { parseBusinessName } from "../../core/brand";

export { BUSINESS_NAME_MAX } from "../../core/brand";

export type Booking = { kind: "shown"; name: string } | { kind: "hidden"; name: string | null };

export function bookingOf({ booking_name, booking_shown }: { booking_name: string | null; booking_shown: number }): Booking {
  const isShown = booking_shown === 1 && booking_name !== null;
  return isShown ? { kind: "shown", name: booking_name } : { kind: "hidden", name: booking_name };
}

export type BookingChoice = { kind: "show"; name: string } | { kind: "hide" };
export type ParsedChoice = BookingChoice | { kind: "refused"; error: string };

export function parseChoice(form: FormData, brandName: string | null = null): ParsedChoice {
  if (form.get("show") === "0") return { kind: "hide" };
  if (brandName !== null) return { kind: "show", name: brandName };
  const name = parseBusinessName(form.get("booking_name"));
  return name.ok ? { kind: "show", name: name.value } : { kind: "refused", error: name.error };
}
