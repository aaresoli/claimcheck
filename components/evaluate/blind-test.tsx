"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import type { BlindItem } from "@/lib/eval/blind";
import { submitBlindAction } from "@/app/actions/eval";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";

type Guess = string;
type BrandOption = { id: string; name: string; shortName: string };

export function BlindTest({ items, nextSeed, machine, brands, studySessionId, blindSessionId }: { items: BlindItem[]; nextSeed: number; machine: Record<string, Guess>; brands: BrandOption[]; studySessionId?: string; blindSessionId: string }) {
  const short = (id: string) => brands.find((b) => b.id === id)?.shortName ?? id;
  const [guesses, setGuesses] = useState<Record<string, Guess>>({});
  const [reviewer, setReviewer] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof submitBlindAction>> | null>(null);
  const [pending, start] = useTransition();
  const done = items.every((i) => guesses[i.itemId]);

  if (result) {
    const machineCorrect = result.answers.filter((a) => machine[a.itemId] === a.truth).length;
    return (
      <div className="space-y-4">
        <div className="max-w-3xl border-y border-line-strong py-6">
          <p className="font-label text-[0.8125rem] text-ink-soft">Your accuracy</p>
          <p className="mt-1.5 font-display text-[3rem] leading-none text-ink tabular-nums">
            {result.correct}/{result.total}
          </p>
          <p className="mt-3 max-w-[70ch] text-sm leading-6 text-ink-soft">
            {Math.round((result.correct / result.total) * 100)}% (target ≥ 80%). For comparison, the heuristic voice scorer guessed {machineCorrect}/{result.total} on the same set.
          </p>
        </div>
        <ul className="max-w-3xl divide-y divide-line border-b border-line-strong">
          {result.answers.map((a, i) => (
            <li key={a.itemId} className="py-3 text-sm leading-6 text-ink">
              Email {i + 1}: you said <strong>{short(a.guess)}</strong>, it was <strong>{short(a.truth)}</strong>{" "}
              <span className="font-mono text-xs text-muted">({a.itemId})</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2 pt-2">
          <ButtonLink href={`/evaluate/blind?seed=${nextSeed}`}>New set</ButtonLink>
          <ButtonLink href="/evaluate" variant="secondary">
            Back to evaluation
          </ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => setResult(await submitBlindAction({ blindSessionId, reviewer, studySessionId, answers: items.map((i) => ({ itemId: i.itemId, guess: guesses[i.itemId] })) })));
      }}
    >
      <ol className="grid gap-x-8 gap-y-10 lg:grid-cols-2">
        {items.map((it, idx) => (
          <li key={it.itemId} className="flex min-w-0 flex-col">
            {/* The email is drawn as the reader sees it (a sheet); the answer sits under it, on the page. */}
            <div className="sheet flex flex-1 flex-col">
            <div className="border-b border-line px-6 pt-5 pb-4">
              <p className="font-label text-[0.8125rem] text-ink-soft">Email {idx + 1}</p>
              <p className="mt-1 font-heading text-[1.0625rem] leading-6 text-ink">{it.draft.subject}</p>
              <p className="mt-0.5 text-sm leading-6 text-ink-soft">{it.draft.preheader}</p>
            </div>
            <p className="flex-1 px-6 py-5 text-[0.9375rem] leading-7 whitespace-pre-wrap text-ink">{it.draft.body.split("\n\n").slice(0, -1).join("\n\n")}</p>
            </div>
            <fieldset className="mt-4 flex gap-2">
              <legend className="sr-only">Which brand wrote email {idx + 1}?</legend>
              {brands.map(({ id: g, name }) => (
                <label
                  key={g}
                  className={cn(
                    "flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-md border px-3 py-2 text-center text-sm font-medium focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent",
                    guesses[it.itemId] === g ? "border-accent bg-accent text-white" : "border-control bg-paper text-ink hover:bg-canvas",
                  )}
                >
                  <input type="radio" className="sr-only" name={it.itemId} checked={guesses[it.itemId] === g} onChange={() => setGuesses({ ...guesses, [it.itemId]: g })} />
                  {name}
                </label>
              ))}
            </fieldset>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3 rounded-xl border border-line-strong bg-canvas px-5 py-4">
        <label className="flex flex-col font-label text-[0.8125rem] text-ink-soft">
          Your name or initials (optional)
          <input value={reviewer} onChange={(e) => setReviewer(e.target.value)} className="mt-1.5 h-10 rounded-md border border-control bg-paper px-3 text-sm font-normal tracking-normal text-ink [font-stretch:100%]" />
        </label>
        <span className="flex-1 pb-2.5 text-sm text-ink-soft tabular-nums">
          {Object.keys(guesses).length}/{items.length} answered
        </span>
        <Button type="submit" disabled={!done || pending}>
          {pending ? "Scoring…" : "Submit guesses"}
        </Button>
        <Link href={`/evaluate/blind?seed=${nextSeed}`} className="inline-flex min-h-10 items-center text-sm text-accent underline-offset-2 hover:underline">
          Different set
        </Link>
      </div>
    </form>
  );
}
