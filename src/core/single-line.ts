export const HIDDEN_CHARACTERS = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu;

export function singleLine(value: unknown): string {
  return typeof value === "string" ? value.replace(HIDDEN_CHARACTERS, " ").replace(/\s+/g, " ").trim() : "";
}
