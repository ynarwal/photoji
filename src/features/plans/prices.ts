export type Currency = "usd" | "gbp" | "eur" | "aud";
// Amounts in each currency's smallest unit, such as cents or pence, as Stripe takes them.
export type Prices = Record<Currency, number>;

export const EVENT_PRICES: Prices = { usd: 1900, gbp: 1500, eur: 1700, aud: 2900 };
export const STUDIO_PRICES: Prices = { usd: 900, gbp: 700, eur: 800, aud: 1400 };
export const REFUND_DAYS = 14;
export const REFUND_NOTICE_DAYS = 7;

export const CURRENCIES: Currency[] = ["usd", "gbp", "eur", "aud"];

export function parseCurrency(value: unknown): Currency | null {
  return CURRENCIES.find((currency) => currency === value) ?? null;
}

const SYMBOLS: Record<Currency, string> = { usd: "$", gbp: "£", eur: "€", aud: "A$" };

// Eurozone members, then the places that use the euro without being members.
const EURO_COUNTRIES = [
  "AT", "BE", "BG", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK",
  "AD", "MC", "SM", "VA", "ME", "XK",
];

export function currencyFor(country: string | undefined): Currency {
  if (country === "GB") return "gbp";
  if (country === "AU") return "aud";
  if (country && EURO_COUNTRIES.includes(country)) return "eur";
  return "usd";
}

export function price(amount: number, currency: Currency): string {
  const isWhole = amount % 100 === 0;
  return `${SYMBOLS[currency]}${(amount / 100).toFixed(isWhole ? 0 : 2)}`;
}

export function eventPrice(currency: Currency): string {
  return price(EVENT_PRICES[currency], currency);
}

export function studioPrice(currency: Currency): string {
  return price(STUDIO_PRICES[currency], currency);
}

export function studioMonth(currency: Currency): string {
  return `${studioPrice(currency)} a month`;
}
