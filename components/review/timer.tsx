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
    <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-2.5 py-1 text-xs text-ink-soft ring-1 ring-line" title="Review time (target ≤ 5 min)">
      <span aria-hidden className={stoppedAt ? "size-1.5 rounded-full bg-muted" : "size-1.5 animate-pulse rounded-full bg-escalate"} />
      <span className="sr-only">Review time</span>
      <span className={over ? "font-semibold text-clarify" : "font-mono"}>{formatDuration(elapsed)}</span>
      <span className="text-muted">/ 5:00</span>
    </span>
  );
}
