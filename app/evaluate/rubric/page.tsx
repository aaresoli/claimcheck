import type { Metadata } from "next";
import { brands } from "@/data/brands";
import { PrintButton } from "@/components/print-button";
import { PageHeader } from "@/components/page-header";
import { TONE_CITATION, TONE_DIMENSIONS } from "@/lib/voice/tone";
import { VOICE_FLOOR } from "@/lib/voice/fidelity";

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
      <PageHeader
        rule={false}
        className="mb-0"
        title="Brand voice rubric — W Hotels vs. Courtyard"
        description={
          <>
            <p>
              The team&apos;s interpretation of public brand positioning (sample, not a Marriott brand standard). Score six mechanics and four tone dimensions 1–5. Required email elements remain a separate compliance gate.
            </p>
            <p className="mt-2 text-xs text-muted">In the tool, a draft gets the &ldquo;on brand&rdquo; label at a voice score of {VOICE_FLOOR.toFixed(1)}/5 or more, once facts and compliance pass. The floor is advisory and never blocks approval.</p>
            <p className="mt-2 text-xs text-muted">Tone scales: <a href={TONE_CITATION.url} className="text-accent underline">{TONE_CITATION.title}</a>, {TONE_CITATION.author}, Nielsen Norman Group ({TONE_CITATION.date}).</p>
          </>
        }
        actions={<PrintButton />}
      />
      <div className="grid gap-8 border-y border-line py-6 md:grid-cols-2 md:divide-x md:divide-line print:grid-cols-2">
        {brands.map((b) => (
          <section key={b.id} className="break-inside-avoid md:px-4 md:first:pl-0 md:last:pr-0">
            <h2 className="text-lg font-semibold text-ink">{b.name}</h2>
            <p className="mt-1 text-sm text-ink-soft">{b.positioning}</p>
            <p className="font-label mt-3 text-xs text-muted">Voice</p>
            <p className="text-sm text-ink-soft">{b.voiceDescriptors.join(" · ")}</p>
            <p className="font-label mt-3 text-xs text-muted">Do</p>
            <ul className="list-disc pl-5 text-sm text-ink-soft">{b.voiceDo.map((d) => <li key={d}>{d}</li>)}</ul>
            <p className="font-label mt-3 text-xs text-muted">Don&apos;t</p>
            <ul className="list-disc pl-5 text-sm text-ink-soft">{b.voiceDont.map((d) => <li key={d}>{d}</li>)}</ul>
            <p className="font-label mt-3 text-xs text-muted">Banned phrases</p>
            <p className="text-sm text-ink-soft">{b.bannedPhrases.map((p) => `“${p}”`).join(", ")}</p>
            <p className="font-label mt-3 text-xs text-muted">Exclusive terms (never in the other brand&apos;s emails)</p>
            <p className="text-sm text-ink-soft">{b.exclusiveTerms.join(", ")}</p>
            <p className="font-label mt-3 text-xs text-muted">Tone targets</p>
            <ul className="text-sm text-ink-soft">{TONE_DIMENSIONS.map((d) => <li key={d.id}>{d.label}: {b.toneTargets[d.id].target}/5</li>)}</ul>
          </section>
        ))}
      </div>
      <section className="break-inside-avoid">
        <h2 className="mb-2 text-lg font-semibold text-ink">Scoring sheet</h2>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Scoring sheet table"><table className="w-full min-w-[680px] border-collapse text-sm">
          <thead>
            <tr className="font-label border-y border-line bg-canvas text-left text-xs text-muted">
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
        </table></div>
        <p className="mt-4 text-sm text-ink-soft">Email ID: ____________ Brand guessed: W / Courtyard Reviewer: ____________ Usefulness (1–5): ____</p>
      </section>
    </article>
  );
}
