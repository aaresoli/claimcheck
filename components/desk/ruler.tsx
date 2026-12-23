"use client";

import { useMemo, type PointerEvent, type ReactNode, type RefObject } from "react";
import { addDays, formatDate, formatDay, weekdayName, windowDays } from "@/lib/dates";
import type { DateWindow } from "@/lib/domain/schemas";
import { ticksOf, type Scale } from "@/lib/desk/calendar";
import { cn } from "@/lib/cn";
import { daysForKey, dragDays } from "./drag";

/** A row of the desk: a label, and a stretch of the shared calendar. */
export function DeskRow({ label, children, className, trackClass }: { label: ReactNode; children?: ReactNode; className?: string; trackClass?: string }) {
  return (
    <div className={cn("desk-row", className)}>
      <div className="min-w-0">{label}</div>
      <div className={cn("relative min-w-0", trackClass)}>{children}</div>
    </div>
  );
}

const longDay = (iso: string) => `${weekdayName(iso)}, ${formatDate(iso)}`;

/** The fixed scale: months, weeks and, while they are wide enough, days. */
export function Ruler({ scale }: { scale: Scale }) {
  const ticks = useMemo(() => ticksOf(scale), [scale]);
  return (
    <div aria-hidden className="relative h-11 overflow-hidden rounded-xs bg-ink font-label text-[0.6875rem] text-on-ink-soft">
      {ticks.map((t) => (
        <span
          key={t.date}
          className={cn("absolute bottom-0 w-px", t.kind === "month" ? "h-full bg-on-ink-soft/70" : t.kind === "week" ? "h-2.5 bg-on-ink-soft/80" : "h-1.5 bg-on-ink-line")}
          style={{ left: `${scale.left(t.date)}%` }}
        >
          {t.label && (
            <span className={cn("absolute whitespace-nowrap", t.kind === "month" ? "top-1 left-1.5 text-xs font-medium text-white" : "bottom-2.5 left-0 -translate-x-1/2 leading-3 tabular-nums")}>{t.label}</span>
          )}
        </span>
      ))}
    </div>
  );
}

/** The send date's flag. It rides on the hairline and is the handle that moves it. */
export function SendFlag({
  date,
  last,
  scale,
  track,
  onMove,
  onDragging,
}: {
  date: string;
  /** The last day an email can still be sent: the day booking closes. */
  last: string;
  scale: Scale;
  track: RefObject<HTMLDivElement | null>;
  onMove: (date: string) => void;
  onDragging: (on: boolean) => void;
}) {
  const place = (iso: string) => onMove(iso < scale.start ? scale.start : iso > last ? last : iso);
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Send date"
      aria-valuemin={0}
      aria-valuemax={Math.max(0, scale.index(last))}
      aria-valuenow={scale.index(date)}
      aria-valuetext={longDay(date)}
      onKeyDown={(e) => {
        const by = daysForKey(e, scale);
        if (by !== null) place(addDays(date, by));
      }}
      onPointerDown={(e) => {
        onDragging(true);
        dragDays(e, track.current, scale, (moved) => place(addDays(date, moved)), () => onDragging(false));
      }}
      className="desk-cursor-x pointer-events-auto absolute top-0 flex h-11 -translate-x-1/2 cursor-grab touch-none items-center gap-1.5 rounded-xs bg-accent px-2.5 text-[0.8125rem] font-medium whitespace-nowrap text-white shadow-lg select-none after:absolute after:-inset-1.5 focus-visible:outline-offset-3 active:cursor-grabbing"
      style={{ left: `clamp(3.25rem, ${scale.mid(date)}%, calc(100% - 3.25rem))` }}
    >
      <Grip />
      {formatDay(date)}
    </div>
  );
}

const Grip = () => (
  <span aria-hidden className="flex gap-[2px] opacity-70">
    <span className="h-3 w-px bg-current" />
    <span className="h-3 w-px bg-current" />
    <span className="h-3 w-px bg-current" />
  </span>
);

/** A window on the calendar with ends that can be dragged: the campaign's booking and stay dates, or a record's. */
export function WindowBar({
  name,
  window: w,
  scale,
  track,
  onChange,
  onDragging,
  move,
  start: startMoves = true,
  tone = "campaign",
}: {
  /** As in "Booking window", for the handles' names. */
  name: string;
  window: DateWindow;
  scale: Scale;
  track: RefObject<HTMLDivElement | null>;
  onChange: (next: DateWindow) => void;
  onDragging?: (on: boolean) => void;
  /** The bar itself can be dragged, keeping its length. */
  move?: boolean;
  start?: boolean;
  tone?: "campaign" | "record" | "changed" | "withdrawn";
}) {
  const off = w.end < scale.start ? "before" : w.start > scale.end ? "after" : null;
  const [cutLeft, cutRight] = [w.start < scale.start, w.end > scale.end];
  const inside = (iso: string) => (iso < scale.start ? scale.start : iso > scale.end ? scale.end : iso);
  const grab = (e: PointerEvent<HTMLElement>, apply: (moved: number) => void) => {
    onDragging?.(true);
    dragDays(e, track.current, scale, apply, () => onDragging?.(false));
  };
  /** An end past the edge of the calendar is taken hold of at the edge. */
  const setEnd = (side: "start" | "end", by: number, from = w[side]) => {
    const to = inside(addDays(from, by));
    onChange(side === "start" ? { start: to > w.end ? w.end : to, end: w.end } : { start: w.start, end: to < w.start ? w.start : to });
  };
  const shift = (by: number) => {
    const start = inside(addDays(w.start, by));
    onChange({ start, end: addDays(start, windowDays(w) - 1) });
  };
  if (off)
    return (
      <p className={cn("flex h-full items-center font-label text-xs text-muted", off === "after" && "justify-end")}>
        {off === "after" ? "Starts after this calendar" : "Ended before this calendar"}
      </p>
    );

  const handle = (side: "start" | "end") => (
    <span
      key={side}
      role="slider"
      tabIndex={0}
      aria-label={`${name}: ${side === "start" ? "first" : "last"} day`}
      aria-valuemin={0}
      aria-valuemax={scale.days - 1}
      aria-valuenow={scale.index(inside(w[side]))}
      aria-valuetext={longDay(w[side])}
      onKeyDown={(e) => {
        const by = daysForKey(e, scale);
        if (by !== null) setEnd(side, by, inside(w[side]));
      }}
      onPointerDown={(e) => {
        const from = inside(w[side]);
        grab(e, (moved) => setEnd(side, moved, from));
      }}
      className={cn(
        "absolute inset-y-0 z-1 flex w-3.5 cursor-ew-resize touch-none items-center justify-center after:absolute after:-inset-x-2 after:-inset-y-1.5 before:h-3 before:w-[3px] before:rounded-full before:bg-current focus-visible:outline-offset-0",
        side === "start" ? "left-0" : "right-0",
      )}
    />
  );
  return (
    <div
      className={cn(
        "absolute inset-y-0 min-w-3.5 border",
        tone === "campaign" && "border-accent bg-accent-soft text-accent",
        tone === "record" && "border-control bg-paper text-ink-soft",
        tone === "changed" && "border-dashed border-accent bg-accent-soft text-accent",
        tone === "withdrawn" && "border-dashed border-control bg-canvas text-muted",
        cutLeft ? "border-l-0" : "rounded-l-sm",
        cutRight ? "border-r-0" : "rounded-r-sm",
      )}
      style={{ left: `${scale.left(w.start)}%`, width: `${scale.right(w.end) - scale.left(w.start)}%` }}
    >
      {move && (
        <span
          role="slider"
          tabIndex={0}
          aria-label={`${name}: move it, keeping its length`}
          aria-valuemin={0}
          aria-valuemax={scale.days - 1}
          aria-valuenow={scale.index(inside(w.start))}
          aria-valuetext={`${longDay(w.start)} to ${longDay(w.end)}`}
          onKeyDown={(e) => {
            const by = daysForKey(e, scale);
            if (by !== null) shift(by);
          }}
          onPointerDown={(e) => grab(e, shift)}
          className="absolute inset-0 cursor-grab touch-none focus-visible:outline-offset-0 active:cursor-grabbing"
        />
      )}
      {startMoves && !cutLeft && handle("start")}
      {handle("end")}
    </div>
  );
}
