"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { addDays, formatApprovedDate, formatDay, formatWindow, windowDays } from "@/lib/dates";
import type { Campaign, EmailDraft, Verdict } from "@/lib/domain/schemas";
import type { DeskClaim, DeskInput, DeskPlane, DeskResult, WhatIf } from "@/lib/desk/engine";
import { calendarFor, scaleOf, type CalendarView } from "@/lib/desk/calendar";
import { AUDIENCES, decodeDesk, encodeDesk } from "@/lib/desk/share";
import { followClaim, nextWorkingDay, outlookOf, runAt, sameDraft, verdictAt } from "@/lib/desk/view";
import { plural } from "@/lib/format";
import { applyFix } from "@/lib/verify/apply-fix";
import { buttonClass } from "@/components/ui/button-class";
import { cn } from "@/lib/cn";
import { openChannel } from "./channel";
import { ClaimDetail } from "./claim-detail";
import { EmailEditor } from "./email-editor";
import { DatePlane } from "./plane";
import { DeskRow, Ruler, SendFlag, WindowBar } from "./ruler";
import { ClaimStrip, describeRun, StampSign, StripKey, StripTable } from "./strips";

export interface DeskHotel {
  id: string;
  name: string;
  brandId: string;
  region: Campaign["region"];
}
export interface DeskExample {
  id: string;
  title: string;
  draft: EmailDraft;
  campaign: Campaign;
}
export interface DeskStart {
  example: string;
  input: DeskInput;
  result: DeskResult;
}

const BLANK = "blank";
const firstOpen = (r: DeskResult) => (r.claims.find((c) => c.part === "body" && c.verdict !== "PASS") ?? r.claims.find((c) => c.verdict !== "PASS") ?? r.claims[0])?.id ?? null;
const changesIn = (w: WhatIf | undefined) => (w?.retired?.length ?? 0) + Object.keys(w?.ends ?? {}).length + Object.keys(w?.amounts ?? {}).length;

/**
 * The time desk: an email, and a calendar that shows for every claim in it on which send dates it is true. The send
 * date is a hairline through all of it. The checker runs in this browser tab, so everything answers while it is moved.
 *
 * `onOpenFull`: this is the short version for the front page; its last button opens the same email on the full desk.
 */
export function TimeDesk({ start, examples, hotels, onOpenFull }: { start: DeskStart; examples: DeskExample[]; hotels: DeskHotel[]; onOpenFull?: (hash: string) => void }) {
  const [input, setInput] = useState(start.input);
  const [result, setResult] = useState(start.result);
  const [example, setExample] = useState(start.example);
  const [selected, setSelected] = useState<string | null>(() => firstOpen(start.result));
  const [view, setView] = useState<CalendarView>("send");
  const [dragging, setDragging] = useState(false);
  const [live, setLive] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [plane, setPlane] = useState<DeskPlane | null>(null);
  const [planeOpen, setPlaneOpen] = useState(false);
  const [hover, setHover] = useState<{ claim: DeskClaim; date: string; y: number } | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  /** The newest state asked for, which every change builds on; `input` follows it, at once or with the answer. */
  const latest = useRef(start.input);
  const answered = useRef(start.result);
  const checker = useRef<ReturnType<typeof openChannel<"check">> | null>(null);
  const glide = useRef<ReturnType<typeof setTimeout> | null>(null);

  const update = useCallback((next: DeskInput, withAnswer = false) => {
    latest.current = next;
    // A new email or calendar appears together with its strips, so nothing is ever drawn on the wrong days.
    if (!withAnswer) setInput(next);
    checker.current?.ask(next);
  }, []);
  const setCampaign = useCallback((part: Partial<Campaign>) => update({ ...latest.current, campaign: { ...latest.current.campaign, ...part } }), [update]);
  const setSend = useCallback((sendDate: string) => sendDate !== latest.current.campaign.sendDate && setCampaign({ sendDate }), [setCampaign]);

  useEffect(() => {
    const channel = openChannel(
      "check",
      (r) => {
        const before = answered.current;
        answered.current = r;
        setInput(latest.current);
        setResult(r);
        setLive(true);
        setProblem(null);
        setSelected((id) => followClaim(id, before, r) ?? firstOpen(r));
      },
      setProblem,
    );
    checker.current = channel;
    channel.ask(latest.current);
    return () => {
      channel.close();
      checker.current = null;
      if (glide.current) clearTimeout(glide.current);
    };
  }, []);

  // A shared desk arrives in the address.
  useEffect(() => {
    const open = async () => {
      const shared = await decodeDesk(window.location.hash, hotels);
      if (!shared) return;
      setExample("shared");
      setView("send");
      update(shared, true);
    };
    void open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [hotels, update]);

  // The map of dates has its own checker, so drawing it never holds up the strips. It is drawn again shortly after the
  // last change.
  const mapper = useRef<ReturnType<typeof openChannel<"plane">> | null>(null);
  useEffect(() => {
    if (!planeOpen) return;
    const channel = openChannel("plane", setPlane, setProblem);
    mapper.current = channel;
    return () => {
      channel.close();
      mapper.current = null;
    };
  }, [planeOpen]);
  useEffect(() => {
    if (!planeOpen) return;
    const wait = setTimeout(() => mapper.current?.ask(input), 200);
    return () => clearTimeout(wait);
  }, [planeOpen, input]);

  const { draft, campaign, calendar, whatIf } = input;
  const scale = useMemo(() => scaleOf(calendar), [calendar]);
  const send = campaign.sendDate;
  const lastSend = campaign.bookingWindow.end < calendar.end ? campaign.bookingWindow.end : calendar.end;
  const { stuck, works } = useMemo(() => outlookOf(result.claims), [result.claims]);
  const verdicts = result.claims.map((c) => verdictAt(c, send));
  const failing = verdicts.filter((v) => v !== "PASS").length;
  const total = result.claims.length;
  const target = failing > stuck.length ? nextWorkingDay(works, send) : null;
  const worksNow = works.find((w) => w.start <= send && send <= w.end);
  const current = result.claims.findIndex((c) => c.id === selected);
  const marks = result.claims.map((c, i) => ({ id: c.id, part: c.part, start: c.start, end: c.end, verdict: verdicts[i] }));
  const hotel = hotels.find((h) => h.id === campaign.propertyId);
  // What is wrong with the email rather than with a claim in it.
  const gaps: Array<{ id: string; verdict: Verdict; title: string; detail: string }> = !result.draft.body.trim()
    ? []
    : [
        ...result.missing.map((m) => ({ id: m.id, verdict: "ESCALATE" as const, title: `${m.label}:`, detail: m.detail.replace(/^Missing\. /, "missing. ") })),
        ...(campaign.audienceSegment ? [] : [{ id: "audience", verdict: "CLARIFY" as const, title: "Audience: not set.", detail: "Until it is, perks can’t be checked against the people who get this email." }]),
      ];
  const tried = changesIn(whatIf);

  const load = (id: string) => {
    const found = examples.find((e) => e.id === id);
    const base = latest.current.campaign;
    const next = found ?? { draft: { subject: "", preheader: "", body: "" }, campaign: base };
    setExample(id);
    setSelected(null);
    update({ draft: next.draft, campaign: next.campaign, writtenFor: next.campaign.sendDate, calendar: calendarFor(next.campaign, view) }, true);
  };
  const show = (next: CalendarView) => {
    setView(next);
    update({ ...latest.current, calendar: calendarFor(latest.current.campaign, next) }, true);
  };
  const setWhatIf = (change: (w: WhatIf) => WhatIf) => update({ ...latest.current, whatIf: change(latest.current.whatIf ?? {}) });

  const glideTo = (to: string) => {
    if (glide.current) clearTimeout(glide.current);
    const from = latest.current.campaign.sendDate;
    const distance = to > from ? windowDays({ start: from, end: to }) - 1 : 1 - windowDays({ start: to, end: from });
    const steps = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : Math.min(Math.abs(distance), 9);
    const step = (i: number) => {
      setSend(i === steps ? to : addDays(from, Math.round((distance * i) / steps)));
      if (i < steps) glide.current = setTimeout(() => step(i + 1), 120);
    };
    if (steps) step(1);
  };

  /** Anywhere on the strips takes hold of the hairline. */
  const dayUnder = (clientX: number) => {
    const box = track.current!.getBoundingClientRect();
    return Math.floor(((clientX - box.left) / box.width) * scale.days);
  };
  const claimUnder = (e: PointerEvent) => result.claims.find((c) => c.id === (e.target as Element).closest("[data-claim]")?.getAttribute("data-claim"));
  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    const claim = claimUnder(e);
    if (!claim || e.button !== 0) return;
    if (glide.current) clearTimeout(glide.current);
    const place = (clientX: number) => {
      const day = scale.dateAt(dayUnder(clientX));
      setSend(day > lastSend ? lastSend : day);
    };
    setSelected(claim.id);
    setHover(null);
    place(e.clientX);
    const region = e.currentTarget;
    region.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => {
      setDragging(true);
      place(ev.clientX);
    };
    const stop = () => {
      setDragging(false);
      region.removeEventListener("pointermove", move);
      region.removeEventListener("pointerup", stop);
      region.removeEventListener("pointercancel", stop);
    };
    region.addEventListener("pointermove", move);
    region.addEventListener("pointerup", stop);
    region.addEventListener("pointercancel", stop);
  };
  const point = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || dragging || e.buttons) return;
    const claim = claimUnder(e);
    const date = claim && scale.dateAt(dayUnder(e.clientX));
    if (!claim || !date || date > lastSend) return setHover(null);
    if (hover?.claim.id === claim.id && hover.date === date) return;
    const row = (e.target as Element).closest("[data-claim]")!.getBoundingClientRect();
    setHover({ claim, date, y: row.top - plot.current!.getBoundingClientRect().top });
  };
  const hoverRun = hover && runAt(hover.claim.strip, hover.date);

  return (
    <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]" data-dragging={dragging || undefined}>
      <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
        <DeskControls
          {...{ example, examples, hotels, campaign, full: !onOpenFull }}
          onExample={load}
          onHotel={(id) => {
            const h = hotels.find((x) => x.id === id);
            if (h) setCampaign({ propertyId: h.id, brandId: h.brandId, region: h.region });
          }}
          onAudience={(id) => setCampaign({ audienceSegment: AUDIENCES.find((a) => a.id === id)?.segment })}
        />
        <EmailEditor
          draft={draft}
          checked={result.draft}
          marks={marks}
          selected={selected}
          heading={hotel?.name ?? campaign.propertyId}
          onChange={(next) => update({ ...latest.current, draft: next })}
          onSelect={setSelected}
        />
        <EditNote example={examples.find((e) => e.id === example)} draft={draft} onRestore={(d) => update({ ...latest.current, draft: d })} />
      </div>

      <div className="min-w-0">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-4">
          <p aria-live="polite" className="min-w-0 flex-1 basis-64 font-heading text-xl leading-7 text-balance text-ink">
            {total === 0
              ? "No claims yet. Write a price, an offer or a hotel fact and its strip appears here."
              : failing === 0
                ? `${total === 1 ? "The one claim holds" : `All ${total} claims hold`} on ${formatDay(send)}${gaps.length ? ", but the email isn’t ready" : ""}.`
                : `${total === 1 ? "The one claim" : `${failing} of ${total} claims`} can’t go out on ${formatDay(send)}.`}
          </p>
          {target && (
            <button type="button" className={buttonClass("primary", "md")} onClick={() => glideTo(target)}>
              Move the send date to {formatDay(target)}
            </button>
          )}
          {!target && worksNow && failing === 0 && (
            <p className="text-sm text-ink-soft">
              {worksNow.start === worksNow.end ? "On this day only." : `${total === 1 ? "It holds" : "They hold"} from ${formatApprovedDate(worksNow.start)} to ${formatApprovedDate(worksNow.end)}.`}
            </p>
          )}
          {!target && failing > 0 && <p className="max-w-64 text-sm leading-5 text-ink-soft">No send date fixes {failing === 1 ? "it" : "them"}: the wording or the record has to change.</p>}
        </div>

        {gaps.length > 0 && (
          <ul className="mb-4 space-y-1.5 text-sm leading-6 text-ink-soft">
            {gaps.map((g) => (
              <li key={g.id} className="flex gap-2">
                <span className="mt-[3px]">
                  <StampSign verdict={g.verdict} />
                </span>
                <span className="min-w-0">
                  <span className="font-medium text-ink">{g.title}</span> {g.detail}
                </span>
              </li>
            ))}
          </ul>
        )}

        {tried > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-l-4 border-accent bg-accent-soft px-3 py-2 text-[0.8125rem] text-ink">
            <p>Trying out {plural(tried, "change")} to approved records. Nothing is saved.</p>
            <button type="button" className="font-medium text-accent underline underline-offset-4 max-sm:min-h-10" onClick={() => update({ ...latest.current, whatIf: undefined })}>
              Undo {tried === 1 ? "it" : "all"}
            </button>
          </div>
        )}

        <div ref={plot} className="relative">
          <DeskRow label={<p className="flex h-11 items-center font-label text-[0.8125rem] text-ink-soft max-sm:hidden">Send date</p>}>
            <Ruler scale={scale} />
          </DeskRow>
          <div className="space-y-1.5 border-b border-line-strong py-3">
            {(["bookingWindow", "stayWindow"] as const).map((key) => (
              <DeskRow
                key={key}
                trackClass="h-6"
                label={
                  <p className="flex min-h-6 flex-wrap items-center gap-x-2 font-label text-xs text-ink-soft">
                    {key === "bookingWindow" ? "Booking" : "Stay"}
                    <span className="relative z-3 bg-paper pr-1 text-muted tabular-nums">{shortWindow(campaign[key])}</span>
                  </p>
                }
              >
                <WindowBar
                  name={key === "bookingWindow" ? "Booking window" : "Stay window"}
                  window={campaign[key]}
                  scale={scale}
                  track={track}
                  move
                  onDragging={setDragging}
                  onChange={(w) => {
                    // Nothing goes out after booking closes, so the send date comes along.
                    const sendDate = key === "bookingWindow" && w.end < latest.current.campaign.sendDate ? (w.end < scale.start ? scale.start : w.end) : latest.current.campaign.sendDate;
                    setCampaign({ [key]: w, sendDate });
                  }}
                />
              </DeskRow>
            ))}
          </div>

          <div className="relative touch-pan-y [&_[data-claim]]:cursor-ew-resize" onPointerDown={scrub} onPointerMove={point} onPointerLeave={() => setHover(null)}>
            {result.claims.map((c, i) => (
              <ClaimStrip key={c.id} claim={c} verdict={verdicts[i]} scale={scale} order={i} selected={c.id === selected} onSelect={setSelected} />
            ))}
            {total > 0 && lastSend < scale.end && (
              <div aria-hidden className="desk-row pointer-events-none absolute inset-0">
                <span className="max-sm:hidden" />
                <div className="relative">
                  <span className="absolute inset-y-0 right-0 flex items-center justify-center border-l border-dashed border-control bg-canvas/80 px-1 text-center font-label text-xs text-muted" style={{ left: `${scale.right(lastSend)}%` }}>
                    <span className="max-sm:hidden">Booking closed</span>
                  </span>
                </div>
              </div>
            )}
          </div>

          {current >= 0 && (
            <ClaimDetail
              claim={result.claims[current]}
              verdict={verdicts[current]}
              scale={scale}
              track={track}
              whatIf={whatIf}
              onDragging={setDragging}
              onFix={(c) => {
                if (!sameDraft(result.draft, latest.current.draft)) return;
                setSelected(null);
                update({ ...latest.current, draft: applyFix(latest.current.draft, c, c.fix) });
              }}
              onEnd={(id, name, end) => setWhatIf((w) => ({ ...w, ends: { ...w.ends, [id]: { ...w.ends?.[id], [name]: end } } }))}
              onAmount={(id, amount) => setWhatIf((w) => ({ ...w, amounts: { ...w.amounts, [id]: amount } }))}
              onRetire={(id, off) => setWhatIf((w) => ({ ...w, retired: [...(w.retired ?? []).filter((x) => x !== id), ...(off ? [id] : [])] }))}
            />
          )}
          {!onOpenFull && planeOpen && plane && (
            <DatePlane
              plane={plane}
              campaign={campaign}
              scale={scale}
              track={track}
              onMove={(sendDate, stayStart) => setCampaign({ sendDate, stayWindow: { start: stayStart, end: addDays(stayStart, windowDays(campaign.stayWindow) - 1) } })}
            />
          )}

          <div className="desk-row pointer-events-none absolute inset-0 z-2">
            <span className="max-sm:hidden" />
            <div ref={track} className="relative">
              <span aria-hidden className="desk-cursor-x absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent" style={{ left: `${scale.mid(send)}%` }} />
              <SendFlag date={send} last={lastSend} scale={scale} track={track} onMove={setSend} onDragging={(on) => { if (glide.current) clearTimeout(glide.current); setDragging(on); }} />
              {hover && hoverRun && (
                <p
                  role="presentation"
                  className="absolute z-4 -translate-x-1/2 -translate-y-full rounded-md bg-ink px-2.5 py-1.5 text-xs whitespace-nowrap text-white shadow-lg"
                  style={{ left: `clamp(6rem, ${scale.mid(hover.date)}%, calc(100% - 6rem))`, top: hover.y - 2 }}
                >
                  {describeRun(hoverRun)}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5 space-y-2 border-t border-line-strong pt-3">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <StripKey />
            <Segmented
              label="Calendar shows"
              value={view}
              options={[["send", "Send dates"], ["campaign", "Whole campaign"]]}
              onChange={show}
            />
          </div>
          <p className="font-label text-xs leading-5 text-muted">
            {problem
              ? `The checker stopped: ${problem} Reload the page to start it again.`
              : live
                ? `${plural(total, "claim")} checked against ${result.records} records, on every send date shown, in ${Math.max(1, Math.round(result.ms))} ms. That ran in this browser tab; what you type is sent nowhere.`
                : "Starting the checker in this browser tab…"}
          </p>
          <StripTable claims={result.claims} date={send} />
          <div className="flex flex-wrap gap-3 pt-1">
            {onOpenFull ? (
              <button
                type="button"
                className={buttonClass("secondary", "sm")}
                onClick={async () => onOpenFull(await encodeDesk(latest.current))}
              >
                Open this email on the full desk
              </button>
            ) : (
              <>
                <button type="button" className={buttonClass("secondary", "sm")} aria-expanded={planeOpen} onClick={() => setPlaneOpen(!planeOpen)}>
                  {planeOpen ? "Hide the map of dates" : "Map every send and stay date"}
                </button>
                <ShareButton desk={() => latest.current} />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const shortWindow = (w: { start: string; end: string }) => (w.start.slice(0, 4) === w.end.slice(0, 4) ? `${formatApprovedDate(w.start)} – ${formatApprovedDate(w.end)}` : formatWindow(w).replace(/, \d{4}(?= –)/, ""));

function Choice({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  const id = useId();
  return (
    <div className="min-w-0 flex-1 basis-40">
      <label htmlFor={id} className="font-label text-xs text-muted">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 h-9 w-full min-w-0 truncate rounded-md border border-control bg-paper px-2 text-sm text-ink max-sm:h-10">
        {children}
      </select>
    </div>
  );
}

function DeskControls({
  example,
  examples,
  hotels,
  campaign,
  full,
  onExample,
  onHotel,
  onAudience,
}: {
  example: string;
  examples: DeskExample[];
  hotels: DeskHotel[];
  campaign: Campaign;
  full: boolean;
  onExample: (id: string) => void;
  onHotel: (id: string) => void;
  onAudience: (id: string) => void;
}) {
  const audience = AUDIENCES.find((a) => a.segment.kind === campaign.audienceSegment?.kind && a.segment.minTier === campaign.audienceSegment?.minTier);
  return (
    <div className="flex flex-wrap gap-3">
      <Choice label="Email" value={example} onChange={onExample}>
        {example === "shared" && <option value="shared">From the link you opened</option>}
        {examples.map((e) => (
          <option key={e.id} value={e.id}>
            {e.title}
          </option>
        ))}
        <option value={BLANK}>Start with a blank email</option>
      </Choice>
      {full && (
        <>
          <Choice label="Hotel" value={campaign.propertyId} onChange={onHotel}>
            {hotels.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </Choice>
          <Choice label="Sent to" value={audience?.id ?? ""} onChange={onAudience}>
            {!audience && <option value="">Not set</option>}
            {AUDIENCES.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </Choice>
        </>
      )}
    </div>
  );
}

function EditNote({ example, draft, onRestore }: { example?: DeskExample; draft: EmailDraft; onRestore: (d: EmailDraft) => void }) {
  const edited = example && !sameDraft(example.draft, draft);
  return (
    <p className="text-[0.8125rem] leading-5 text-muted">
      {edited ? (
        <>
          You changed this email.{" "}
          <button type="button" className="font-medium text-accent underline underline-offset-4" onClick={() => onRestore(example.draft)}>
            Put the original back
          </button>
        </>
      ) : (
        "Edit any of it. Each change is checked as you type."
      )}
    </p>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-md border border-control p-0.5">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => v !== value && onChange(v)}
          className={cn("rounded-sm px-2.5 py-1 font-label text-xs max-sm:min-h-10", v === value ? "bg-ink text-white" : "text-ink-soft hover:bg-canvas")}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function ShareButton({ desk }: { desk: () => DeskInput }) {
  const [said, setSaid] = useState<string | null>(null);
  return (
    <button
      type="button"
      className={buttonClass("secondary", "sm")}
      onClick={async () => {
        const hash = await encodeDesk(desk());
        window.history.replaceState(null, "", hash);
        try {
          await navigator.clipboard.writeText(window.location.href);
          setSaid("Link copied");
        } catch {
          setSaid("The link is in the address bar");
        }
        setTimeout(() => setSaid(null), 2500);
      }}
    >
      <span aria-live="polite">{said ?? "Copy a link to this desk"}</span>
    </button>
  );
}
