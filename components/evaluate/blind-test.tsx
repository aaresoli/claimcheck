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
        <div className="rounded-xl border border-line bg-paper p-6">
          <p className="text-sm text-muted">Your accuracy</p>
          <p className="text-5xl font-semibold text-ink">
            {result.correct}/{result.total}
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            {Math.round((result.correct / result.total) * 100)}% (target ≥ 80%). For comparison, the heuristic voice scorer guessed {machineCorrect}/{result.total} on the same set.
          </p>
        </div>
        <ul className="grid gap-2 md:grid-cols-2">
          {result.answers.map((a, i) => (
            <li key={a.itemId} className={cn("rounded-lg px-3 py-2 text-sm ring-1", a.truth === a.guess ? "bg-pass-soft ring-pass-line" : "bg-escalate-soft ring-escalate-line")}>
              Email {i + 1}: you said <strong>{short(a.guess)}</strong>, it was <strong>{short(a.truth)}</strong>{" "}
              <span className="text-xs text-muted">({a.itemId})</span>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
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
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => setResult(await submitBlindAction({ blindSessionId, reviewer, studySessionId, answers: items.map((i) => ({ itemId: i.itemId, guess: guesses[i.itemId] })) })));
      }}
    >
      <ol className="grid gap-4 lg:grid-cols-2">
        {items.map((it, idx) => (
          <li key={it.itemId} className="flex flex-col rounded-xl border border-line bg-paper">
            <div className="border-b border-line px-4 py-3">
              <p className="text-[11px] font-semibold tracking-wider text-muted uppercase">Email {idx + 1}</p>
              <p className="font-semibold text-ink">{it.draft.subject}</p>
              <p className="text-xs text-muted">{it.draft.preheader}</p>
            </div>
            <p className="flex-1 px-4 py-3 text-sm leading-6 whitespace-pre-wrap text-ink-soft">{it.draft.body.split("\n\n").slice(0, -1).join("\n\n")}</p>
            <fieldset className="flex gap-2 border-t border-line px-4 py-3">
              <legend className="sr-only">Which brand wrote email {idx + 1}?</legend>
              {brands.map(({ id: g, name }) => (
                <label
                  key={g}
                  className={cn(
                    "flex-1 cursor-pointer rounded-lg px-3 py-2 text-center text-sm font-medium ring-1",
                    guesses[it.itemId] === g ? "bg-ink text-white ring-ink" : "bg-paper text-ink ring-line-strong hover:bg-canvas",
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
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-paper p-4">
        <label className="flex flex-col text-xs text-ink-soft">
          Your name or initials (optional)
          <input value={reviewer} onChange={(e) => setReviewer(e.target.value)} className="mt-1 h-9 rounded-md border border-line-strong px-2.5 text-sm" />
        </label>
        <span className="flex-1 text-xs text-muted">
          {Object.keys(guesses).length}/{items.length} answered
        </span>
        <Button type="submit" disabled={!done || pending}>
          {pending ? "Scoring…" : "Submit guesses"}
        </Button>
        <Link href={`/evaluate/blind?seed=${nextSeed}`} className="text-sm text-accent hover:underline">
          Different set
        </Link>
      </div>
    </form>
  );
}
