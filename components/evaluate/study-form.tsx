"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { openStudyTaskAction, startStudyAction, submitStudyAction } from "@/app/actions/study";
import { Button } from "@/components/ui/button";
import type { Condition, EmailPart, StudyMark } from "@/lib/eval/study";
import { maxAllowedMarkLength } from "@/lib/eval/study";
import type { EmailDraft, Source } from "@/lib/domain/schemas";
import { assessSource } from "@/lib/scope/assess";

export function StudyStart() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          try {
            const sessionId = await startStudyAction(code, consent);
            router.push(`/evaluate/study?session=${sessionId}`);
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          }
        });
      }}
      className="space-y-5 rounded-xl border border-line-strong bg-paper px-6 py-6"
    >
      <label className="block font-label text-[0.8125rem] text-ink">
        Participant code (initials or assigned code)
        <input
          required
          maxLength={40}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="mt-1.5 block h-10 w-full rounded-md border border-control bg-paper px-3 text-sm font-normal tracking-normal text-ink [font-stretch:100%]"
        />
      </label>
      <label className="flex items-start gap-3 text-sm leading-6 text-ink">
        <input
          className="mt-1 size-4 shrink-0 accent-accent"
          type="checkbox"
          required
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />{" "}
        I consent to my timed, deidentified review responses being used for this capstone study. I may stop at any time.
      </label>
      <p className="border-t border-line pt-4 text-sm leading-6 text-ink-soft">
        You will review eight different emails: four with a source packet and four with ClaimCheck. Please take the brand blind test separately.
      </p>
      <Button type="submit" disabled={pending || !consent}>
        {pending ? "Starting…" : "Start study"}
      </Button>
      {error && <p role="alert" className="text-sm text-escalate">{error}</p>}
    </form>
  );
}

export function StudyPrintButton() {
  return (
    <Button type="button" variant="secondary" onClick={() => window.print()}>
      Print source packet
    </Button>
  );
}

/** Render text with highlighted spans for marks in this section. */
export function HighlightedText({
  text,
  part,
  marks,
}: {
  text: string;
  part: EmailPart;
  marks: StudyMark[];
}) {
  const partMarks = marks
    .filter((m) => m.part === part && m.start >= 0 && m.end <= text.length && m.end > m.start)
    .sort((a, b) => a.start - b.start);

  if (partMarks.length === 0) {
    return <span data-part={part}>{text}</span>;
  }

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  for (let i = 0; i < partMarks.length; i++) {
    const m = partMarks[i];
    if (m.start > cursor) {
      nodes.push(<span key={`text-${cursor}`}>{text.slice(cursor, m.start)}</span>);
    }
    const highlightStart = Math.max(cursor, m.start);
    const highlightEnd = Math.max(highlightStart, m.end);
    if (highlightEnd > highlightStart) {
      nodes.push(
        <mark
          key={`mark-${m.start}-${m.end}-${i}`}
          className="rounded-sm bg-clarify-soft px-0.5 text-ink ring-1 ring-clarify font-medium"
          title={`Mark: ${text.slice(highlightStart, highlightEnd)}`}
        >
          {text.slice(highlightStart, highlightEnd)}
        </mark>,
      );
    }
    cursor = Math.max(cursor, highlightEnd);
  }

  if (cursor < text.length) {
    nodes.push(<span key={`text-end`}>{text.slice(cursor)}</span>);
  }

  return <span data-part={part}>{nodes}</span>;
}

export function StudyDecisionForm({
  sessionId,
  emailId,
  condition,
  draft,
  ready = true,
  externalMarks,
  onMarksChange,
}: {
  sessionId: string;
  emailId: string;
  condition: Condition;
  draft?: EmailDraft;
  ready?: boolean;
  externalMarks?: StudyMark[];
  onMarksChange?: (marks: StudyMark[]) => void;
}) {
  const router = useRouter();
  const [internalMarks, setInternalMarks] = useState<StudyMark[]>([]);
  const marks = externalMarks ?? internalMarks;
  const updateMarks = useCallback(
    (newMarks: StudyMark[]) => {
      if (onMarksChange) onMarksChange(newMarks);
      else setInternalMarks(newMarks);
    },
    [onMarksChange],
  );

  const [note, setNote] = useState("");
  const [rating, setRating] = useState("");
  const [phraseInput, setPhraseInput] = useState("");
  const [selectedPart, setSelectedPart] = useState<EmailPart>("body");
  const [markError, setMarkError] = useState("");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [pending, start] = useTransition();

  // Keyed by session, not participant code: codes are typed by hand and get reused, and a new session must never start
  // with another session's marks for the same email.
  const answersKey = `claimcheck.study.answers.${sessionId}.${emailId}`;
  const timerKey = `claimcheck.study.start.${sessionId}.${emailId}`;

  // Record server-side task start and restore in-progress answers from localStorage
  useEffect(() => {
    openStudyTaskAction({ sessionId, emailId }).catch(() => {});

    try {
      const saved = localStorage.getItem(answersKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- restore saved answers from localStorage on mount
        if (Array.isArray(parsed.marks)) updateMarks(parsed.marks);
        if (typeof parsed.note === "string") setNote(parsed.note);
        if (typeof parsed.rating === "string") setRating(parsed.rating);
      }
    } catch {
      /* ignore */
    }
  }, [sessionId, emailId, answersKey, updateMarks]);

  // Save in-progress answers to localStorage on change
  useEffect(() => {
    try {
      localStorage.setItem(answersKey, JSON.stringify({ marks, note, rating }));
    } catch {
      /* ignore */
    }
  }, [answersKey, marks, note, rating]);

  // Local client timer for display
  useEffect(() => {
    const current = Number(sessionStorage.getItem(timerKey));
    const started = current > 0 ? current : Date.now();
    if (!current) sessionStorage.setItem(timerKey, String(started));
    const tick = () => setSeconds(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [timerKey]);

  const addMarkFromOffsets = (part: EmailPart, startIdx: number, endIdx: number, phraseText?: string) => {
    setMarkError("");
    setError("");
    if (!draft) return;
    const text = draft[part];
    if (startIdx < 0 || endIdx <= startIdx || endIdx > text.length) {
      setMarkError("Selection is outside the email text.");
      return;
    }
    const maxLen = maxAllowedMarkLength(text, startIdx);
    if (endIdx - startIdx > maxLen) {
      setMarkError("Mark the specific words, not the whole email");
      return;
    }
    const actualText = phraseText ?? text.slice(startIdx, endIdx);
    // Don't add duplicate marks
    if (marks.some((m) => m.part === part && m.start === startIdx && m.end === endIdx)) {
      setMarkError("This span is already marked.");
      return;
    }
    updateMarks([...marks, { part, start: startIdx, end: endIdx, text: actualText }]);
  };

  const handleAddPhrase = () => {
    setMarkError("");
    const phrase = phraseInput.trim();
    if (!phrase) return;
    if (!draft) {
      // Fallback if draft not provided
      updateMarks([...marks, { part: selectedPart, start: 0, end: phrase.length, text: phrase }]);
      setPhraseInput("");
      return;
    }

    // Look in selected part first, then other parts
    const searchOrder: EmailPart[] = [selectedPart, "body", "subject", "preheader"].filter(
      (v, i, a) => a.indexOf(v) === i,
    ) as EmailPart[];

    let foundPart: EmailPart | null = null;
    let foundStart = -1;

    for (const p of searchOrder) {
      const idx = draft[p].indexOf(phrase);
      if (idx >= 0) {
        foundPart = p;
        foundStart = idx;
        break;
      }
    }

    if (!foundPart || foundStart < 0) {
      setMarkError(`"${phrase}" was not found in the email.`);
      return;
    }

    addMarkFromOffsets(foundPart, foundStart, foundStart + phrase.length, phrase);
    setPhraseInput("");
  };

  const handleCaptureSelection = () => {
    setMarkError("");
    const selection = window.getSelection();
    const text = selection?.toString().trim();
    if (!text) {
      setMarkError("Select text in the email first, then click 'Add selected text'.");
      return;
    }
    if (!draft) return;

    // Search where in draft the selection came from
    const parts: EmailPart[] = ["subject", "preheader", "body"];
    const foundPart = parts.find((p) => draft[p].includes(text));
    if (!foundPart) {
      setMarkError("The selected text is not part of this email.");
      return;
    }
    const startIdx = draft[foundPart].indexOf(text);
    addMarkFromOffsets(foundPart, startIdx, startIdx + text.length, text);
  };

  const removeMark = (idx: number) => {
    updateMarks(marks.filter((_, i) => i !== idx));
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          try {
            await submitStudyAction({
              sessionId,
              emailId,
              condition,
              marks,
              note,
              ...(condition === "tool" ? { usefulness: Number(rating) } : {}),
            });
            try {
              localStorage.removeItem(answersKey);
              sessionStorage.removeItem(timerKey);
            } catch {
              /* ignore */
            }
            router.push(`/evaluate/study?session=${sessionId}`);
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          }
        });
      }}
      className="space-y-5 overflow-clip rounded-xl border border-line-strong bg-paper px-5 pb-5"
    >
      <div className="-mx-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line-strong bg-canvas px-5 py-3.5">
        <p className="font-heading text-base text-ink">
          Decision for this email ·{" "}
          <span role="timer" aria-label="Review timer" className="font-mono font-semibold tabular-nums">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </span>
        </p>
        <span className="text-[0.8125rem] text-ink-soft">Answers auto-save in this browser</span>
      </div>

      <div className="space-y-2">
        <label className="block font-heading text-[0.9375rem] text-ink">Mark problem phrases</label>
        <p className="max-w-[70ch] text-sm leading-6 text-ink-soft">
          Select words in the email and click <strong>Add selected text</strong>, or type/paste the exact phrase below.
          Mark specific words (short phrases like prices or perks), not the whole email.
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button type="button" variant="secondary" size="sm" onClick={handleCaptureSelection}>
            Add selected text
          </Button>
          <span className="text-sm text-ink-soft">or</span>
          <select
            aria-label="Email section"
            value={selectedPart}
            onChange={(e) => setSelectedPart(e.target.value as EmailPart)}
            className="h-8 rounded-md border border-control bg-paper px-2 text-sm text-ink max-sm:h-10"
          >
            <option value="body">Body</option>
            <option value="subject">Subject</option>
            <option value="preheader">Preheader</option>
          </select>
          <input
            type="text"
            aria-label="Problem phrase"
            placeholder="Type or paste exact phrase…"
            value={phraseInput}
            onChange={(e) => setPhraseInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddPhrase();
              }
            }}
            className="h-8 min-w-[180px] flex-1 rounded-md border border-control bg-paper px-3 text-sm text-ink max-sm:h-10"
          />
          <Button type="button" variant="secondary" size="sm" onClick={handleAddPhrase}>
            Add mark
          </Button>
        </div>

        {markError && (
          <p role="alert" className="text-sm font-medium text-escalate">
            {markError}
          </p>
        )}

        {marks.length > 0 ? (
          <div className="mt-3 space-y-1.5">
            <p className="font-label text-[0.8125rem] text-ink-soft">Active marks ({marks.length})</p>
            <ul className="border-t border-line" aria-label="Problem phrases">
              {marks.map((m, idx) => (
                <li
                  key={`${m.part}-${m.start}-${m.end}-${idx}`}
                  className="flex items-center justify-between gap-3 border-b border-line py-2 text-sm text-ink"
                >
                  <span className="font-label text-[0.8125rem] text-clarify">[{m.part === "subject" ? "Subject" : "Body"}]</span>
                  <span className="min-w-0 flex-1 truncate font-medium">
                    &ldquo;{m.text ?? (draft ? draft[m.part].slice(m.start, m.end) : `${m.start}-${m.end}`)}&rdquo;
                  </span>
                  <span className="font-label text-xs text-ink-soft tabular-nums max-sm:hidden">
                    chars {m.start}–{m.end}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove mark ${idx + 1}`}
                    onClick={() => removeMark(idx)}
                    className="ml-1 text-sm font-semibold text-escalate hover:underline max-sm:min-h-10"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-ink-soft">No problem phrases marked yet (leave blank if no issues found).</p>
        )}
      </div>

      <label className="block font-heading text-[0.9375rem] text-ink">
        Decision note
        <textarea
          aria-label="Decision note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="Explain your decision (what you found and why)…"
          className="mt-1.5 block w-full rounded-md border border-control bg-paper px-3 py-2 text-sm leading-6 font-normal tracking-normal text-ink [font-stretch:100%]"
        />
      </label>

      {condition === "tool" && (
        <label className="block font-heading text-[0.9375rem] text-ink">
          ClaimCheck usefulness (1–5)
          <select
            aria-label="ClaimCheck usefulness"
            required
            value={rating}
            onChange={(e) => setRating(e.target.value)}
            className="ml-2 h-10 rounded-md border border-control bg-paper px-2 text-sm font-normal tracking-normal text-ink [font-stretch:100%]"
          >
            <option value="">Choose</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}

      <Button type="submit" disabled={pending || !ready}>
        {pending ? "Saving…" : "Record decision"}
      </Button>

      {!ready && <p className="text-sm text-ink-soft">Run ClaimCheck on this email before recording your decision.</p>}
      {error && <p role="alert" className="text-sm text-escalate">{error}</p>}
    </form>
  );
}

/** Complete client-side view for manual study tasks: email with interactive marking, source packet, decision form. */
export function ManualStudyTaskView({
  sessionId,
  emailId,
  draft,
  campaign,
  packet,
}: {
  sessionId: string;
  emailId: string;
  draft: EmailDraft;
  campaign: {
    brandId: string;
    propertyId: string;
    region: string;
    sendDate: string;
    bookingWindow: { start: string; end: string };
    stayWindow: { start: string; end: string };
  };
  packet: Source[];
}) {
  const [marks, setMarks] = useState<StudyMark[]>([]);

  return (
    <>
      <div className="flex justify-end print:hidden">
        <StudyPrintButton />
      </div>

      <section
        aria-labelledby="email-heading"
        tabIndex={0}
        aria-label="Email to review text container"
        className="sheet max-w-3xl px-6 py-6 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:px-10 sm:py-8"
      >
        <h2 id="email-heading" className="font-heading text-base text-ink">
          Email to review
        </h2>
        <p className="mt-4 border-t border-line pt-4 text-[0.9375rem] leading-7 text-ink">
          <strong>Subject:</strong> <HighlightedText text={draft.subject} part="subject" marks={marks} />
        </p>
        <p className="mt-1 text-[0.9375rem] leading-7 text-ink-soft">
          <strong className="text-ink">Preheader:</strong> <HighlightedText text={draft.preheader} part="preheader" marks={marks} />
        </p>
        <div className="mt-4 border-t border-line pt-5 text-[0.9375rem] leading-7 whitespace-pre-wrap text-ink">
          <HighlightedText text={draft.body} part="body" marks={marks} />
        </div>
      </section>

      <section
        aria-labelledby="packet-heading"
        className="break-before-page overflow-clip rounded-xl border border-line-strong bg-paper"
      >
        <div className="border-b border-line-strong bg-canvas px-5 py-4">
        <h2 id="packet-heading" className="font-heading text-lg text-ink">
          Source packet
        </h2>
        <p className="mt-1.5 text-sm leading-6 text-ink-soft">
          Brand {campaign.brandId} · Hotel {campaign.propertyId} · Region {campaign.region} · Send {campaign.sendDate} ·
          Booking {campaign.bookingWindow.start} to {campaign.bookingWindow.end} · Stay {campaign.stayWindow.start} to{" "}
          {campaign.stayWindow.end}
        </p>
        <p className="mt-1 text-sm leading-6 text-ink-soft">
          Spatially relevant registry records, including records that may be draft, retired, or outside a date window.
          Check each status, value and window yourself.
        </p>
        </div>
        <div className="divide-y divide-line px-5">
          {packet.map((source) => (
            <article key={source.id} className="break-inside-avoid py-4 text-sm leading-6">
              <h3 className="font-heading text-[0.9375rem] text-ink">
                {source.title} · {source.id}
              </h3>
              <p className="mt-0.5 text-ink-soft">
                {source.claimType} · {source.status} · owner {source.ownerId} · {source.provenance.kind} record
              </p>
              {source.enterpriseCampaignId && (
                <p className="text-ink-soft">
                  Enterprise campaign {source.enterpriseCampaignId} · hotel{" "}
                  {assessSource(source, campaign as unknown as import("@/lib/domain/schemas").Campaign).participating
                    ? "opted in"
                    : "not opted in"}
                </p>
              )}
              <p className="text-[0.8125rem] leading-5 text-ink-soft">
                Published {source.publishWindow.start} to {source.publishWindow.end} · Booking{" "}
                {source.bookingWindow ? `${source.bookingWindow.start} to ${source.bookingWindow.end}` : "unrestricted"} ·
                Stay {source.stayWindow ? `${source.stayWindow.start} to ${source.stayWindow.end}` : "unrestricted"}
              </p>
              <pre className="mt-2 rounded-lg bg-canvas px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap text-ink">
                {JSON.stringify(source.value, null, 2)}
              </pre>
              {source.notes && <p className="mt-2 text-[0.8125rem] leading-5 text-ink-soft">Note: {source.notes}</p>}
            </article>
          ))}
        </div>
      </section>

      <div className="print:hidden">
        <StudyDecisionForm
          sessionId={sessionId}
          emailId={emailId}
          condition="manual"
          draft={draft}
          externalMarks={marks}
          onMarksChange={setMarks}
        />
      </div>
    </>
  );
}
