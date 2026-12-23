"use client";

import { useMemo, useState, type PointerEvent, type RefObject } from "react";
import { addDays, formatApprovedDate, formatDay } from "@/lib/dates";
import type { Campaign } from "@/lib/domain/schemas";
import type { DeskPlane } from "@/lib/desk/engine";
import { ticksOf, type Scale } from "@/lib/desk/calendar";
import { buttonClass } from "@/components/ui/button-class";
import { cn } from "@/lib/cn";
import { DeskRow } from "./ruler";

const HEIGHT = 264;

/** How dark a cell is: the share of the claims that fail there, in four steps of one ink. */
const SHADES = ["fill-[#dfe3f0]", "fill-[#c0c7de]", "fill-[#99a3c5]", "fill-[#6f7aa3]"];
const shadeOf = (failing: number, total: number) => SHADES[Math.min(SHADES.length - 1, Math.floor((failing / Math.max(1, total)) * SHADES.length))];
const sameRun = (runs: DeskPlane["sends"], date: string) => runs.findIndex((r) => r.start <= date && date <= r.end);

/** Send date across (the desk's own calendar), first night of the stay down. The green ground is where the email is true. */
export function DatePlane({
  plane,
  campaign,
  scale,
  track,
  onMove,
}: {
  plane: DeskPlane;
  campaign: Campaign;
  scale: Scale;
  track: RefObject<HTMLDivElement | null>;
  onMove: (sendDate: string, stayStart: string) => void;
}) {
  const { nearest, texts } = plane;
  const [over, setOver] = useState<{ send: string; stay: string; x: number; y: number } | null>(null);
  const never = useMemo(() => new Set(plane.never), [plane]);
  const months = useMemo(() => ticksOf(scale).filter((t) => t.kind === "month" && t.label), [scale]);
  const failingAt = (send: string, stay: string) => plane.cells[sameRun(plane.stays, stay)]?.[sameRun(plane.sends, send)];
  const at = (e: PointerEvent) => {
    const box = track.current!.getBoundingClientRect();
    const top = e.currentTarget.getBoundingClientRect().top;
    const x = (e.clientX - box.left) / box.width;
    const y = (e.clientY - top) / HEIGHT;
    return { send: scale.dateAt(Math.floor(x * scale.days)), stay: scale.dateAt(Math.floor(y * scale.days)), x, y };
  };
  const last = campaign.bookingWindow.end;
  const read = (send: string, stay: string) => {
    if (send > last) return "Booking has closed.";
    const failing = failingAt(send, stay);
    if (!failing) return "The stay would be over before the email goes out.";
    const open = failing.filter((i) => !never.has(i));
    if (!open.length) return never.size ? `Every claim passes but the ${never.size} that no date fixes.` : "Every claim passes.";
    const names = [...new Set(open.map((i) => texts[i]))];
    return `${open.length} of ${texts.length} fail: ${names.slice(0, 2).map((n) => `“${n.length > 34 ? `${n.slice(0, 32)}…` : n}”`).join(", ")}${names.length > 2 ? ` and ${names.length - 2} more` : ""}.`;
  };
  const here = nearest?.movedDays === 0;
  return (
    <section aria-label="Dates that work">
      <div className="relative z-3 bg-paper pt-6 pb-4">
        <h2 className="font-heading text-lg leading-6 text-ink">Dates that work</h2>
        <p className="mt-1 max-w-[75ch] text-sm leading-6 text-ink-soft">
          Every send date against every first night of the stay, with the stay kept at {plane.stayDays} days.{" "}
          {nearest
            ? here
              ? "The dates you have now work."
              : `The nearest dates that work: send ${formatDay(nearest.sendDate)}${nearest.stayWindow.start === campaign.stayWindow.start ? ", with the stay as it is" : `, for stays from ${formatApprovedDate(nearest.stayWindow.start)} to ${formatApprovedDate(nearest.stayWindow.end)}`}.`
            : "No pair of dates on this calendar works for all of it."}
          {plane.never.length > 0 && ` ${plane.never.length === 1 ? "One claim fails" : `${plane.never.length} claims fail`} on every date and ${plane.never.length === 1 ? "is" : "are"} left out: the wording has to change.`}
        </p>
        {nearest && !here && (
          <button type="button" className={buttonClass("secondary", "sm", "mt-3")} onClick={() => onMove(nearest.sendDate, nearest.stayWindow.start)}>
            Move to those dates
          </button>
        )}
      </div>
      <DeskRow
        label={
          <div className="relative flex h-full flex-col justify-between font-label text-xs text-muted sm:pb-0">
            <div aria-hidden className="max-sm:hidden">
              {months.map((m) => (
                <span key={m.date} className="absolute right-0" style={{ top: `calc(${scale.left(m.date)}% + 2px)` }}>
                  {m.label!.slice(0, 3)}
                </span>
              ))}
            </div>
            <p className="max-w-36 leading-4">First night of the stay, downwards. Send date, across.</p>
            <ul className="space-y-1.5 max-sm:mt-2 max-sm:mb-2">
              <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-[1px] bg-mark-pass" />Every claim passes</li>
              <li className="flex items-center gap-2">
                <span aria-hidden className="flex"><span className="size-3 bg-[#dfe3f0]" /><span className="size-3 bg-[#99a3c5]" /><span className="size-3 bg-[#6f7aa3]" /></span>
                Some to all fail
              </li>
            </ul>
          </div>
        }
      >
        <div
          role="img"
          aria-label={`Map of send dates and stay dates. ${read(campaign.sendDate, campaign.stayWindow.start)}`}
          className="relative cursor-crosshair touch-pan-y overflow-hidden border border-line-strong bg-canvas"
          style={{ height: HEIGHT }}
          onPointerMove={(e) => setOver(at(e))}
          onPointerLeave={() => setOver(null)}
          onPointerUp={(e) => {
            const p = at(e);
            onMove(p.send > last ? last : p.send, p.stay);
          }}
        >
          <svg aria-hidden className="absolute inset-0 size-full" viewBox={`0 0 ${scale.days} ${scale.days}`} preserveAspectRatio="none" shapeRendering="crispEdges">
            {plane.cells.flatMap((row, r) =>
              row.map((failing, c) => {
                if (!failing) return null;
                const [send, stay] = [plane.sends[c], plane.stays[r]];
                const open = failing.filter((i) => !never.has(i)).length;
                return (
                  <rect
                    key={`${r}-${c}`}
                    x={scale.index(send.start)}
                    y={scale.index(stay.start)}
                    width={scale.index(send.end) + 1 - scale.index(send.start)}
                    height={scale.index(stay.end) + 1 - scale.index(stay.start)}
                    className={open ? shadeOf(open, texts.length - never.size) : "fill-mark-pass"}
                  />
                );
              }),
            )}
          </svg>
          {last < scale.end && (
            <span aria-hidden className="absolute inset-y-0 right-0 flex items-center justify-center text-center font-label text-xs text-muted" style={{ left: `${scale.right(last)}%` }}>
              Booking closed
            </span>
          )}
          {campaign.stayWindow.start >= scale.start && campaign.stayWindow.start <= scale.end && (
            <>
              <span aria-hidden className="absolute inset-x-0 h-px bg-accent" style={{ top: `${scale.mid(campaign.stayWindow.start)}%` }} />
              <span
                aria-hidden
                className="absolute size-3 -translate-1/2 rounded-full border-2 border-accent bg-paper"
                style={{ left: `${scale.mid(campaign.sendDate)}%`, top: `${scale.mid(campaign.stayWindow.start)}%` }}
              />
            </>
          )}
          {over && (
            <div
              className={cn("pointer-events-none absolute z-4 w-56 rounded-md bg-ink px-2.5 py-2 text-xs leading-4 text-white shadow-lg", over.x > 0.5 ? "-translate-x-[calc(100%+12px)]" : "translate-x-3", over.y > 0.6 && "-translate-y-full")}
              style={{ left: `${over.x * 100}%`, top: `${over.y * 100}%` }}
            >
              <p className="font-medium">
                Send {formatDay(over.send)}, stay {formatApprovedDate(over.stay)} to {formatApprovedDate(addDays(over.stay, plane.stayDays - 1))}
              </p>
              <p className="mt-1 text-on-ink-soft">{read(over.send, over.stay)}</p>
            </div>
          )}
        </div>
      </DeskRow>
    </section>
  );
}
