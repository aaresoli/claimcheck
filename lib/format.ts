import type { Currency } from "@/lib/domain/schemas";

const SYMBOL: Record<Currency, string> = { USD: "$", EUR: "€" };

/** 289 → "$289"; 12.5 → "$12.50" */
export function formatMoney(amount: number, currency: Currency): string {
  const n = Number.isInteger(amount) ? amount.toLocaleString("en-US") : amount.toFixed(2);
  return `${SYMBOL[currency]}${n}`;
}

export function formatPercent(n: number): string {
  return `${n}%`;
}

export function formatMultiplier(n: number): string {
  return `${n}X`;
}
