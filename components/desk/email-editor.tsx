"use client";

import { useMemo, type ReactNode } from "react";
import type { EmailDraft, EmailPart, Verdict } from "@/lib/domain/schemas";
import { carryRange } from "@/lib/desk/view";
import { cn } from "@/lib/cn";

export interface Mark {
  id: string;
  part: EmailPart;
  start: number;
  end: number;
  verdict: Verdict;
}

const MARK: Record<Verdict, string> = {
  PASS: "decoration-pass/70 decoration-dotted decoration-[1.5px]",
  CLARIFY: "bg-clarify-soft decoration-mark-clarify decoration-2",
  ESCALATE: "bg-escalate-soft decoration-escalate decoration-[3px]",
};
const SELECTED: Record<Verdict, string> = { PASS: "bg-pass-soft", CLARIFY: "bg-clarify-line/60", ESCALATE: "bg-escalate-line/60" };

/**
 * One part of the email: a text area lying over the same words set in clear ink, which carry the marks. Both share one
 * grid cell and one text style, so the marks stay under their words and the field grows with the text.
 */
function Field({
  part,
  label,
  value,
  checked,
  marks,
  selected,
  onChange,
  onSelect,
  oneLine,
  className,
}: {
  part: EmailPart;
  label: string;
  value: string;
  /** The text the marks were found in; the marks are carried over to `value` until the next answer. */
  checked: string;
  marks: Mark[];
  selected: string | null;
  onChange: (part: EmailPart, text: string) => void;
  onSelect: (id: string) => void;
  oneLine?: boolean;
  className?: string;
}) {
  const placed = useMemo(
    () => marks.flatMap((m) => (carryRange(checked, value, m) ? [{ ...m, ...carryRange(checked, value, m)! }] : [])).sort((a, b) => a.start - b.start),
    [marks, checked, value],
  );
  const nodes: ReactNode[] = [];
  let at = 0;
  for (const m of placed) {
    if (m.start < at) continue;
    nodes.push(value.slice(at, m.start));
    nodes.push(
      <span key={m.id} data-verdict={m.verdict} className={cn("underline underline-offset-[5px] [box-decoration-break:clone] transition-[background-color] duration-200", MARK[m.verdict], selected === m.id && SELECTED[m.verdict])}>
        {value.slice(m.start, m.end)}
      </span>,
    );
    at = m.end;
  }
  nodes.push(value.slice(at));

  const text = cn("whitespace-pre-wrap [overflow-wrap:break-word]", className);
  return (
    <div className="grid min-w-0 *:[grid-area:1/1]">
      <div aria-hidden className={cn(text, "min-w-0 text-transparent select-none")}>
        {nodes}
        {"\u200b"}
      </div>
      <textarea
        aria-label={label}
        value={value}
        rows={1}
        maxLength={20_000}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onChange(part, oneLine ? e.target.value.replace(/\s*\n\s*/g, " ") : e.target.value)}
        onSelect={(e) => {
          const { selectionStart, selectionEnd } = e.currentTarget;
          const hit = selectionStart === selectionEnd && document.activeElement === e.currentTarget ? placed.find((m) => m.start <= selectionStart && selectionStart <= m.end) : undefined;
          if (hit) onSelect(hit.id);
        }}
        className={cn(text, "relative block h-full w-full min-w-0 resize-none overflow-hidden rounded-xs [text-rendering:inherit] [word-spacing:inherit] bg-transparent text-ink focus-visible:outline-1 focus-visible:outline-offset-4")}
      />
    </div>
  );
}

export function EmailEditor({
  draft,
  checked,
  marks,
  selected,
  heading,
  onChange,
  onSelect,
}: {
  draft: EmailDraft;
  checked: EmailDraft;
  marks: Mark[];
  selected: string | null;
  heading: string;
  onChange: (draft: EmailDraft) => void;
  onSelect: (id: string) => void;
}) {
  const of = useMemo(() => {
    const by: Record<EmailPart, Mark[]> = { subject: [], preheader: [], body: [] };
    for (const m of marks) by[m.part].push(m);
    return by;
  }, [marks]);
  const field = (part: EmailPart, label: string, className: string, oneLine?: boolean) => (
    <Field
      part={part}
      label={label}
      value={draft[part]}
      checked={checked[part]}
      marks={of[part]}
      selected={selected}
      onChange={(p, text) => onChange({ ...draft, [p]: text })}
      onSelect={onSelect}
      oneLine={oneLine}
      className={className}
    />
  );
  return (
    <div role="group" aria-label="The email. Edit it and it is checked again." className="sheet min-w-0">
      <p className="border-b border-line px-5 py-2.5 font-label text-xs text-muted sm:px-6">{heading}</p>
      <div className="space-y-1.5 border-b border-line px-5 py-4 sm:px-6">
        {field("subject", "Subject", "font-heading text-lg leading-7", true)}
        {field("preheader", "Preheader", "text-base leading-6 sm:text-sm sm:leading-6", true)}
      </div>
      {/* The desk stays in reach of a long email: on phones the body scrolls in its sheet, beside the strips it is kept to the window. */}
      <div className="scroll-shade">
        <div className="scroll-shade-body max-h-64 overflow-y-auto px-5 py-5 sm:px-6 lg:max-h-[max(20rem,calc(100vh-27rem))]">{field("body", "Body", "text-base leading-7 sm:text-[0.9375rem]")}</div>
      </div>
    </div>
  );
}
