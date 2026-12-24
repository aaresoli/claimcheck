"use client";

import { useEffect, useRef, useState } from "react";
import type { SecondReaderProblem, SecondReading } from "@/lib/domain/schemas";
import { SECOND_READER_PROBLEM_LABEL } from "@/lib/domain/labels";
import { DEFAULT_VLLM_MODEL, VLLM_MODEL_TITLE } from "@/lib/llm/config";
import { MIN_DISMISSAL_REASON } from "@/lib/review/gate";
import type { SecondReaderNote } from "@/lib/second-reader/notes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/** What the model said is wrong, as the reader's opinion in one plain sentence. */
const WHY: Record<SecondReaderProblem, string> = {
  contradicts: "The model thinks the record says something different.",
  not_valid: "The model thinks the record is a draft or retired, or doesn't cover this email's dates or this hotel.",
  wrong_scope: "The model thinks the record belongs to another hotel, brand or region, or is for members only.",
  no_record: "The model found no record that mentions this.",
  rule: "The model thinks this breaks a house rule.",
};

export const SECOND_READER_ID = "second-reader";

/** The model's name for people; a server's own model name when another one is configured. */
const modelName = (model: string) => (model === DEFAULT_VLLM_MODEL ? VLLM_MODEL_TITLE : model);

/** The sentence with the questioned words marked. */
function Quoted({ note }: { note: SecondReaderNote }) {
  const at = note.sentence.indexOf(note.text);
  if (at < 0) return <>“{note.text}”</>;
  return (
    <>
      “{note.sentence.slice(0, at)}
      <mark className="bg-transparent font-medium text-ink underline decoration-clarify decoration-2 underline-offset-4">{note.text}</mark>
      {note.sentence.slice(at + note.text.length)}”
    </>
  );
}

/** The records the model named, in the registry's own words. */
function Records({ note }: { note: SecondReaderNote }) {
  if (!note.records.length) return note.problem === "no_record" ? null : <p className="mt-2 text-[0.8125rem] leading-5 text-ink-soft">It named no record.</p>;
  return (
    <ul className="mt-2 space-y-1.5" aria-label="Records it points to">
      {note.records.map((r) => (
        <li key={r.key} className="border-l-2 border-line-strong pl-3 text-[0.8125rem] leading-5 text-ink-soft">
          {r.text}
          {r.sourceId && <span className="font-mono text-xs text-muted"> {r.sourceId}</span>}
        </li>
      ))}
    </ul>
  );
}

function Question({
  note,
  asksAgain,
  disabled,
  onAnswer,
  onShowClaim,
}: {
  note: SecondReaderNote;
  /** The second reader answered this time and didn't repeat this question, so say where it comes from. */
  asksAgain: boolean;
  disabled: boolean;
  /** Resolves to an error message, or null when the answer was saved. */
  onAnswer: (noteId: string, reason: string | null) => Promise<string | null>;
  onShowClaim: (claimId: string) => void;
}) {
  const [composing, setComposing] = useState(false);
  // A reason given before the last change is a starting point, not an answer: the person reads it and sends it again.
  const [reason, setReason] = useState(note.earlierAnswer?.reason ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const wasComposing = useRef(false);
  // The caret goes to the reason when the form opens, and back to the button when it is cancelled.
  useEffect(() => {
    if (composing) field.current?.focus();
    else if (wasComposing.current) opener.current?.focus();
    wasComposing.current = composing;
  }, [composing]);

  const send = async (value: string | null) => {
    setBusy(true);
    setError(null);
    const failed = await onAnswer(note.id, value);
    setBusy(false);
    if (failed) setError(failed);
  };
  const enough = reason.trim().length >= MIN_DISMISSAL_REASON;
  const { dismissal } = note;

  return (
    <li className="py-4 text-sm leading-6" data-testid="second-reader-question">
      <p className="flex flex-wrap items-center gap-1.5">
        <Badge tone={dismissal ? "neutral" : "clarify"}>{dismissal ? "Dismissed" : "Question"}</Badge>
        <span className="font-label text-[0.8125rem] text-ink">{SECOND_READER_PROBLEM_LABEL[note.problem]}</span>
        <span className="font-label text-xs text-ink-soft">in the {note.part}</span>
      </p>
      <p className="mt-2 max-w-[70ch] text-ink-soft">
        <Quoted note={note} />
      </p>
      {dismissal ? (
        <p className="mt-2 max-w-[70ch] text-ink-soft">
          <span className="font-medium text-ink">{dismissal.by}:</span> “{dismissal.reason}”
        </p>
      ) : (
        <>
          <p className="mt-2 max-w-[70ch] text-ink">
            {WHY[note.problem]}{" "}
            <span className="text-ink-soft">{note.claimIds.length ? "The check passed this claim, and that result stands." : "The check found no claim in these words, so it didn't examine them."}</span>
          </p>
          <Records note={note} />
          {asksAgain && <p className="mt-2 max-w-[70ch] text-[0.8125rem] leading-5 text-ink-soft">Asked at an earlier check of this same text and not repeated this time. It stays until someone answers it.</p>}
          {note.earlierAnswer && (
            <p className="mt-2 max-w-[70ch] text-ink-soft" data-testid="earlier-answer">
              <span className="font-medium text-ink">Dismissed by {note.earlierAnswer.by} before the last change:</span> “{note.earlierAnswer.reason}” Check that it still holds.
            </p>
          )}
        </>
      )}

      {composing && !dismissal ? (
        <form
          className="mt-3 space-y-3 rounded-lg bg-canvas px-4 py-3.5 ring-1 ring-line ring-inset"
          onSubmit={(e) => {
            e.preventDefault();
            if (enough) void send(reason.trim());
          }}
        >
          <label htmlFor={`sr-reason-${note.id}`} className="block font-label text-[0.8125rem] text-ink-soft">
            Why is this text right as it is?
          </label>
          <textarea
            id={`sr-reason-${note.id}`}
            ref={field}
            rows={2}
            value={reason}
            maxLength={1000}
            aria-describedby={`sr-hint-${note.id}`}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-md border border-control bg-paper px-3 py-2 text-sm leading-6 text-ink focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30"
          />
          <p id={`sr-hint-${note.id}`} className="text-xs leading-5 text-ink-soft">
            At least {MIN_DISMISSAL_REASON} characters. Your name and reason go in the audit record.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" type="submit" disabled={disabled || busy || !enough} busy={busy}>
              {busy ? "Dismissing…" : "Dismiss question"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setComposing(false)} disabled={busy} className="not-disabled:hover:bg-paper">
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {dismissal ? (
            <Button size="sm" variant="secondary" onClick={() => void send(null)} disabled={disabled || busy} busy={busy}>
              {busy ? "Reopening…" : "Reopen"}
              <span className="sr-only"> the question about “{note.text}”</span>
            </Button>
          ) : (
            <>
              <Button ref={opener} size="sm" variant="secondary" onClick={() => setComposing(true)} disabled={disabled}>
                Dismiss with a reason
                <span className="sr-only">: “{note.text}”</span>
              </Button>
              {note.claimIds.length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => onShowClaim(note.claimIds[0])}>
                  Show the claim
                  <span className="sr-only"> “{note.text}”</span>
                </Button>
              )}
            </>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-escalate">
          {error}
        </p>
      )}
    </li>
  );
}

/**
 * The second reader's questions, below the email. It never looks like a verdict: no stamp, no green, and with nothing to
 * ask it says the results come from the rules. A question stands beside a passed claim and waits for a person.
 */
export function SecondReaderPanel({
  reading,
  notes,
  stale,
  busy,
  onAnswer,
  onShowClaim,
}: {
  reading: SecondReading;
  notes: SecondReaderNote[];
  stale: boolean;
  busy: boolean;
  onAnswer: (noteId: string, reason: string | null) => Promise<string | null>;
  onShowClaim: (claimId: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [said, setSaid] = useState("");
  const questions = notes.filter((n) => n.kind === "question");
  const open = questions.filter((n) => !n.dismissal);
  const agreements = notes.length - questions.length;
  const left = (n: number) => (n ? `${n} ${n === 1 ? "question" : "questions"} left` : "no questions left");

  const answer = async (noteId: string, reason: string | null) => {
    const failed = await onAnswer(noteId, reason);
    if (!failed) {
      // The button that was pressed is gone: keep the keyboard in this section and say what changed.
      setSaid(reason === null ? `Question reopened, ${left(open.length + 1)}.` : `Question dismissed, ${left(open.length - 1)}.`);
      heading.current?.focus();
    }
    return failed;
  };

  return (
    <section id={SECOND_READER_ID} aria-labelledby="second-reader-h" className="scroll-mt-48 border-t border-line-strong pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="second-reader-h" ref={heading} tabIndex={-1} className="font-heading text-lg text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
          Second reader
        </h3>
        {stale ? (
          <Badge tone="clarify">Stale: re-check</Badge>
        ) : (
          <span className={cn("text-sm font-semibold", open.length ? "text-clarify" : "text-ink-soft")}>
            {open.length ? `${open.length} ${open.length === 1 ? "question blocks" : "questions block"} approval` : questions.length ? "All questions answered" : "No questions"}
          </span>
        )}
      </div>
      <p className="mt-1 max-w-[70ch] text-sm leading-6 text-ink-soft">
        An AI model&apos;s opinion of the whole email. The model ({modelName(reading.model)}) wasn&apos;t trained for this check and is sometimes wrong. It can&apos;t change a result.
        {questions.length > 0 && " Answer each question by fixing the text or dismissing the question with a reason."}
      </p>
      {reading.unanswered && (
        <p className="mt-2 max-w-[70ch] text-sm leading-6 text-ink" data-testid="second-reader-unanswered">
          It didn&apos;t read the email at this check. What follows is from an earlier check of this same text.
        </p>
      )}
      <p role="status" className="sr-only">
        {said}
      </p>
      {questions.length > 0 ? (
        <ul className="mt-4 divide-y divide-line border-y border-line" aria-label="Questions from the second reader">
          {[...open, ...questions.filter((n) => n.dismissal)].map((n) => (
            <Question key={`${n.id}-${n.dismissal ? "dismissed" : "open"}`} note={n} asksAgain={Boolean(n.carried) && !reading.unanswered} disabled={stale || busy} onAnswer={answer} onShowClaim={onShowClaim} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 max-w-[70ch] text-sm leading-6 text-ink">
          {agreements ? "It questioned nothing the check had passed." : "It reported nothing."} That confirms nothing: the results on this page come from the rules.
        </p>
      )}
      {(agreements > 0 || reading.unusable > 0) && (
        <p className="mt-3 max-w-[70ch] text-[0.8125rem] leading-5 text-ink-soft">
          {[
            agreements > 0 && `It also agreed with the check on ${agreements} flagged ${agreements === 1 ? "statement" : "statements"}.`,
            reading.unusable > 0 && `${reading.unusable} ${reading.unusable === 1 ? "report was" : "reports were"} dropped because the quote couldn't be found in the email.`,
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      )}
    </section>
  );
}

/** Beside the verdict counts: open questions, linking to the section. Drawn like "not examined", not like a verdict. */
export function SecondReaderCount({ count, muted }: { count: number; muted: boolean }) {
  return (
    <a
      href={`#${SECOND_READER_ID}`}
      data-testid="second-reader-count"
      title="Questions from the second reader that nobody has answered; each blocks approval"
      className="inline-flex items-baseline gap-1.5 border-l border-line pl-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <span className={cn("font-display text-[1.375rem] leading-none tabular-nums", count && !muted ? "text-clarify" : "text-muted")}>{count}</span>{" "}
      <span className="font-label text-xs text-ink-soft underline decoration-control underline-offset-4">{count === 1 ? "question" : "questions"}</span>
    </a>
  );
}
