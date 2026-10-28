/**
 * Small-sample uncertainty for the evaluation's proportions (catch rate, false-positive rate, coverage).
 *
 * With 15 planted mistakes, "15/15 = 100%" says much less than it seems: the Wilson score interval (Wilson, 1927) is the
 * standard interval for a binomial proportion that stays well-behaved at 0% and 100% and with small n, where the
 * textbook normal ("Wald") interval collapses to [100%, 100%]. Reported at 95% confidence.
 */

/** z for a two-sided 95% interval. */
export const Z95 = 1.959963984540054;

export interface Interval {
  /** Point estimate k / n (0 when n = 0). */
  p: number;
  low: number;
  high: number;
  k: number;
  n: number;
}

/** Wilson score interval for k successes out of n trials. With n = 0 the interval is the whole [0, 1]. */
export function wilson(k: number, n: number, z: number = Z95): Interval {
  if (n === 0) return { p: 0, low: 0, high: 1, k, n };
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { p, low: Math.max(0, center - half), high: Math.min(1, center + half), k, n };
}

/** One decimal, except a whole 0% or 100% (after rounding, so 0.99999… prints as 100%). */
const pct1 = (x: number) => {
  const r = Math.round(x * 1000) / 10;
  return `${r === 0 || r === 100 ? r : r.toFixed(1)}%`;
};

/** "92.4–100%" */
export function formatInterval(i: Interval): string {
  return `${pct1(i.low).replace("%", "")}–${pct1(i.high)}`;
}

/** Pool several k/n results (e.g., first runs of four fresh holdouts) into one proportion with its interval. */
export function pooled(parts: Array<{ k: number; n: number }>): Interval {
  return wilson(
    parts.reduce((s, x) => s + x.k, 0),
    parts.reduce((s, x) => s + x.n, 0),
  );
}
