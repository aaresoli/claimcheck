"use client";

import type { Claim, EmailPart, VerdictRecord } from "@/lib/domain/schemas";
import { CLAIM_TYPE_LABEL, VERDICT_LABEL } from "@/lib/domain/labels";
import { VERDICT_STYLE } from "@/components/verdict";
import { cn } from "@/lib/cn";

function Highlighted({
  text,
  claims,
  verdicts,
  focusedId,
  onFocus,
}: {
  text: string;
  claims: Claim[];
  verdicts: Map<string, VerdictRecord>;
  focusedId: string | null;
  onFocus: (id: string) => void;
}) {
  const nodes: React.ReactNode[] = [];
  let at = 0;
  for (const c of [...claims].sort((a, b) => a.start - b.start)) {
    if (c.start < at) continue;
    if (c.start > at) nodes.push(text.slice(at, c.start));
    const v = verdicts.get(c.id);
    const verdict = v?.result ?? "PASS";
    nodes.push(
      <button
        key={c.id}
        id={`mark-${c.id}`}
        type="button"
        onClick={() => onFocus(c.id)}
        aria-label={`${c.text} — ${VERDICT_LABEL[verdict]} (${CLAIM_TYPE_LABEL[c.claimType]})`}
        className={cn(
          "inline cursor-pointer rounded-sm px-0.5 text-left underline decoration-2 underline-offset-4 transition-colors [box-decoration-break:clone]",
          VERDICT_STYLE[verdict].mark,
          focusedId === c.id && cn("ring-2 ring-offset-1", VERDICT_STYLE[verdict].ring),
        )}
      >
        {c.text}
      </button>,
    );
    at = c.end;
  }
  if (at < text.length) nodes.push(text.slice(at));
  return <>{nodes}</>;
}

export function EmailPreview({
  draft,
  claims,
  verdicts,
  focusedId,
  onFocus,
  propertyName,
}: {
  draft: { subject: string; preheader: string; body: string };
  claims: Claim[];
  verdicts: Map<string, VerdictRecord>;
  focusedId: string | null;
  onFocus: (id: string) => void;
  propertyName: string;
}) {
  const of = (p: EmailPart) => claims.filter((c) => c.part === p);
  return (
    <article aria-label="Email preview with highlighted claims" className="overflow-hidden rounded-xl border border-line bg-paper shadow-sm">
      <div className="space-y-1 border-b border-line bg-canvas/60 px-6 py-4">
        <p className="text-[11px] font-semibold tracking-widest text-muted uppercase">{propertyName}</p>
        <p className="text-lg font-semibold text-ink">
          <span className="sr-only">Subject: </span>
          <Highlighted text={draft.subject} claims={of("subject")} verdicts={verdicts} focusedId={focusedId} onFocus={onFocus} />
        </p>
        <p className="text-sm text-muted">
          <span className="sr-only">Preheader: </span>
          <Highlighted text={draft.preheader} claims={of("preheader")} verdicts={verdicts} focusedId={focusedId} onFocus={onFocus} />
        </p>
      </div>
      <div className="px-6 py-5 text-[15px] leading-7 whitespace-pre-wrap text-ink">
        <Highlighted text={draft.body} claims={of("body")} verdicts={verdicts} focusedId={focusedId} onFocus={onFocus} />
      </div>
    </article>
  );
}
