"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { startStudyAction, submitStudyAction } from "@/app/actions/study";
import { Button } from "@/components/ui/button";
import type { Condition } from "@/lib/eval/study";

export function StudyStart() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return <form onSubmit={(event) => { event.preventDefault(); start(async () => { try { router.push(`/evaluate/study?session=${await startStudyAction(code, consent)}`); } catch (e) { setError(String(e)); } }); }} className="space-y-4 rounded-xl border border-line bg-paper p-5">
    <label className="block text-sm font-medium text-ink">Participant code (initials or assigned code)<input required maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 block w-full rounded border border-line p-2" /></label>
    <label className="flex gap-2 text-sm text-ink-soft"><input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I consent to my timed, deidentified review responses being used for this capstone study. I may stop at any time.</label>
    <p className="text-sm text-muted">You will review eight different emails: four with a source packet and four with ClaimCheck. Please take the brand blind test separately.</p>
    <Button type="submit" disabled={pending || !consent}>{pending ? "Starting…" : "Start study"}</Button>
    {error && <p role="alert" className="text-sm text-escalate">{error}</p>}
  </form>;
}

export function StudyPrintButton() { return <Button type="button" variant="secondary" onClick={() => window.print()}>Print source packet</Button>; }

export function StudyDecisionForm({ sessionId, emailId, condition, ready = true }: { sessionId: string; emailId: string; condition: Condition; ready?: boolean }) {
  const router = useRouter();
  const [marks, setMarks] = useState("");
  const [note, setNote] = useState("");
  const [rating, setRating] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const key = `claimcheck.study.start.${sessionId}.${emailId}`;
  useEffect(() => {
    const current = Number(sessionStorage.getItem(key));
    const started = current > 0 ? current : Date.now();
    if (!current) sessionStorage.setItem(key, String(started));
    const tick = () => setSeconds(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    tick(); const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [key]);
  const capture = () => {
    const selection = window.getSelection()?.toString().trim();
    if (selection) setMarks((old) => old ? `${old}\n${selection}` : selection);
  };
  return <form onSubmit={(event) => { event.preventDefault(); start(async () => { try {
    const started = Number(sessionStorage.getItem(key));
    await submitStudyAction({ sessionId, emailId, condition, durationMs: Date.now() - started, marks: marks.split("\n").map((s) => s.trim()).filter(Boolean), note, ...(condition === "tool" ? { usefulness: Number(rating) } : {}) });
    sessionStorage.removeItem(key); router.push(`/evaluate/study?session=${sessionId}`); router.refresh();
  } catch (e) { setError(String(e)); } }); }} className="space-y-3 rounded-xl border border-line bg-paper p-5">
    <p className="font-medium text-ink">Decision for this email · <span role="timer" aria-label="Review timer" className="tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span></p>
    <p className="text-sm text-muted">Mark each problem by copying its exact phrase from the email, one phrase per line. Leave blank if you found none. Add a note explaining your decision.</p>
    <Button type="button" variant="secondary" size="sm" onClick={capture}>Add selected text</Button>
    <label className="block text-sm font-medium">Problem phrases<textarea aria-label="Problem phrases" value={marks} onChange={(e) => setMarks(e.target.value)} rows={4} className="mt-1 block w-full rounded border border-line p-2" /></label>
    <label className="block text-sm font-medium">Decision note<textarea aria-label="Decision note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="mt-1 block w-full rounded border border-line p-2" /></label>
    {condition === "tool" && <label className="block text-sm font-medium">ClaimCheck usefulness (1–5)<select aria-label="ClaimCheck usefulness" required value={rating} onChange={(e) => setRating(e.target.value)} className="ml-2 rounded border border-line p-2"><option value="">Choose</option>{[1,2,3,4,5].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>}
    <Button type="submit" disabled={pending || !ready}>{pending ? "Saving…" : "Record decision"}</Button>
    {!ready && <p className="text-xs text-muted">Run ClaimCheck on this email before recording your decision.</p>}
    {error && <p role="alert" className="text-sm text-escalate">{error}</p>}
  </form>;
}
