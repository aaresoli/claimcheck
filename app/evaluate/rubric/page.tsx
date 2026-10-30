import type { Metadata } from "next";
import { brands } from "@/data/brands";
import { PrintButton } from "@/components/print-button";
import { TONE_CITATION, TONE_DIMENSIONS } from "@/lib/voice/tone";

export const metadata: Metadata = { title: "Voice rubric" };

const DIMENSIONS = [
  ["Brand vocabulary", "Uses its own brand's vocabulary; never the other brand's exclusive terms."],
  ["Avoids off-brand phrases", "No banned phrases for this brand."],
  ["Sentence rhythm", "Average sentence length fits the brand (W short and punchy; Courtyard clear and complete)."],
  ["Exclamation density", "Energy through words, not punctuation; within the brand's limit."],
  ["Talks to the reader", "Second person (“you / your”) used naturally."],
  ["Register fits the brand", "W: nightlife, design, music, the scene. Courtyard: work, ease, practical comfort."],
];

export default function RubricPage() {
  return (
    <article className="mx-auto max-w-4xl space-y-8 print:max-w-none">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-accent uppercase">ClaimCheck · printable</p>
          <h1 className="text-2xl font-semibold text-ink">Brand voice rubric — W Hotels vs. Courtyard</h1>
          <p className="mt-1 text-sm text-muted">
            The team&apos;s interpretation of public brand positioning (sample, not a Marriott brand standard). Score six mechanics and four tone dimensions 1–5. Required email elements remain a separate compliance gate.
          </p>
          <p className="mt-2 text-xs text-muted">Tone scales: <a href={TONE_CITATION.url} className="text-accent underline">{TONE_CITATION.title}</a>, {TONE_CITATION.author}, Nielsen Norman Group ({TONE_CITATION.date}).</p>
        </div>
        <PrintButton />
      </header>
      <div className="grid gap-6 md:grid-cols-2 print:grid-cols-2">
        {brands.map((b) => (
          <section key={b.id} className="rounded-xl border border-line bg-paper p-5 break-inside-avoid">
            <h2 className="text-lg font-semibold text-ink">{b.name}</h2>
            <p className="mt-1 text-sm text-ink-soft">{b.positioning}</p>
            <p className="mt-3 text-xs font-semibold text-muted uppercase">Voice</p>
            <p className="text-sm text-ink-soft">{b.voiceDescriptors.join(" · ")}</p>
            <p className="mt-3 text-xs font-semibold text-muted uppercase">Do</p>
            <ul className="list-disc pl-5 text-sm text-ink-soft">{b.voiceDo.map((d) => <li key={d}>{d}</li>)}</ul>
            <p className="mt-3 text-xs font-semibold text-muted uppercase">Don&apos;t</p>
            <ul className="list-disc pl-5 text-sm text-ink-soft">{b.voiceDont.map((d) => <li key={d}>{d}</li>)}</ul>
            <p className="mt-3 text-xs font-semibold text-muted uppercase">Banned phrases</p>
            <p className="text-sm text-ink-soft">{b.bannedPhrases.map((p) => `“${p}”`).join(", ")}</p>
            <p className="mt-3 text-xs font-semibold text-muted uppercase">Exclusive terms (never in the other brand&apos;s emails)</p>
            <p className="text-sm text-ink-soft">{b.exclusiveTerms.join(", ")}</p>
            <p className="mt-3 text-xs font-semibold text-muted uppercase">Tone targets</p>
            <ul className="text-sm text-ink-soft">{TONE_DIMENSIONS.map((d) => <li key={d.id}>{d.label}: {b.toneTargets[d.id].target}/5</li>)}</ul>
          </section>
        ))}
      </div>
      <section className="break-inside-avoid">
        <h2 className="mb-2 text-lg font-semibold text-ink">Scoring sheet</h2>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b-2 border-ink text-left">
              <th className="py-2 pr-3">Dimension</th>
              <th className="py-2 pr-3">Scoring guidance</th>
              {[1, 2, 3, 4, 5].map((n) => (
                <th key={n} className="w-10 py-2 text-center">
                  {n}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...DIMENSIONS, ...TONE_DIMENSIONS.map((d) => [d.label, `Position 1 = ${d.first}; position 5 = ${d.second}. Score by distance from the brand target.`])].map(([d, desc]) => (
              <tr key={d} className="border-b border-line">
                <td className="py-2.5 pr-3 font-medium text-ink">{d}</td>
                <td className="py-2.5 pr-3 text-ink-soft">{desc}</td>
                {[1, 2, 3, 4, 5].map((n) => (
                  <td key={n} className="text-center">
                    <span className="inline-block size-4 rounded-sm border border-ink-soft" aria-hidden />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-sm text-ink-soft">Email ID: ____________ Brand guessed: W / Courtyard Reviewer: ____________ Usefulness (1–5): ____</p>
      </section>
    </article>
  );
}
