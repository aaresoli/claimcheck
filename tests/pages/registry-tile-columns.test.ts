import { describe, expect, it } from "vitest";
import { tileColumns } from "@/components/sources/tile-columns";
import { ClaimType } from "@/lib/domain/schemas";

const lastRow = (n: number, cols: number) => n % cols || cols;

describe("registry content-type tile grid", () => {
  it("never leaves a lone orphan tile for the current content types at any breakpoint cap", () => {
    const n = ClaimType.options.length;
    for (const max of [3, 5, 10]) {
      const cols = tileColumns(n, max);
      expect(cols).toBeLessThanOrEqual(max);
      if (n > cols) expect(lastRow(n, cols)).toBeGreaterThan(1);
    }
  });

  it("prefers a column count that fills every row", () => {
    expect(tileColumns(9, 3)).toBe(3);
    expect(tileColumns(9, 5)).toBe(3);
    expect(tileColumns(9, 10)).toBe(9);
    expect(tileColumns(8, 5)).toBe(4);
    expect(tileColumns(12, 10)).toBe(6);
  });

  it("falls back to the fullest last row when nothing divides evenly", () => {
    expect(tileColumns(7, 5)).toBe(4); // 4 + 3 rather than 5 + 2
    expect(tileColumns(1, 3)).toBe(1);
  });
});
