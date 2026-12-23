import type { KeyboardEvent, PointerEvent } from "react";
import type { Scale } from "@/lib/desk/calendar";

/**
 * Drag something along the calendar. `onDay` gets the number of whole days moved since the grab; the pointer is captured,
 * so the drag keeps going outside the handle. `track` is the element the calendar is laid out on.
 */
export function dragDays(e: PointerEvent<HTMLElement>, track: HTMLElement | null, scale: Scale, onDay: (moved: number) => void, onEnd?: () => void) {
  if (e.button !== 0 || !track) return;
  e.stopPropagation();
  const handle = e.currentTarget;
  const { width } = track.getBoundingClientRect();
  const from = e.clientX;
  const perDay = width / scale.days;
  let last = 0;
  handle.setPointerCapture(e.pointerId);
  const move = (ev: globalThis.PointerEvent) => {
    const moved = Math.round((ev.clientX - from) / perDay);
    if (moved === last) return;
    last = moved;
    onDay(moved);
  };
  const stop = () => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", stop);
    handle.removeEventListener("pointercancel", stop);
    onEnd?.();
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", stop);
  handle.addEventListener("pointercancel", stop);
}

/** Arrow keys move a day, Page Up and Page Down a week, Home and End to the ends of the calendar. */
export function daysForKey(e: KeyboardEvent, scale: Scale): number | null {
  const steps: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -7, PageUp: 7, Home: -scale.days, End: scale.days };
  const step = steps[e.key];
  if (step === undefined || e.metaKey || e.ctrlKey || e.altKey) return null;
  e.preventDefault();
  return step;
}
