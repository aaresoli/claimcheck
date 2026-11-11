"use client";

import { useEffect, useState } from "react";

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Live review timer: starts when Step 4 opens, stops at approval (supports the "≤ 5 min per email" metric). */
export function ReviewTimer({ startedAt, stoppedAt }: { startedAt: number | null; stoppedAt: number | null }) {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!startedAt || stoppedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt, stoppedAt]);
  if (!startedAt) return null;
  const elapsed = Math.max(0, (stoppedAt ?? now) - startedAt);
  const over = elapsed > 5 * 60_000;
  return (
    <span className="inline-flex items-baseline gap-1.5 font-label text-xs tabular-nums text-ink-soft" title="Review time (target ≤ 5 min)">
      <span className="sr-only">Review time</span>
      <span className={over ? "font-semibold text-clarify" : "text-ink-soft"}>{formatDuration(elapsed)}</span>
      <span className="text-muted">/ 5:00</span>
    </span>
  );
}
