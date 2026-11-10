/**
 * Column count for `n` tiles with at most `max` per row: the widest count that fills every row exactly, or failing
 * that the one leaving the fullest last row, so the tile grid never leaves a lone orphan when a better fit exists.
 */
export function tileColumns(n: number, max: number): number {
  if (n <= max) return Math.max(n, 1);
  let best = max;
  let bestFill = 0;
  for (let c = max; c >= 2; c--) {
    const fill = n % c === 0 ? c : n % c;
    if (fill / c > bestFill / best) {
      best = c;
      bestFill = fill;
    }
    if (fill === c) return c;
  }
  return best;
}
