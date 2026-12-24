import type { ReactNode } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { formatDate } from "@/lib/dates";
import { rowLabel } from "@/lib/eval/modes";
import { formatInterval, wilson } from "@/lib/eval/stats";
import { checkerSentence, headline, PENDING, readModelCard, roundSentence, SETUP_LABEL, type ModelCard, type Round } from "@/lib/model-card";
import { ComparisonRow } from "./comparison";
import { SmallModelsSection } from "./small-models";

const TITLE = "What fine-tuning did for source linking";
const Pending = () => <span className="text-muted">pending</span>;

/** The whole /model page from the raw card, so a broken or half-filled card can be tested as readers would see it. */
export function ModelCardView({ raw }: { raw: unknown }) {
  const read = readModelCard(raw);
  if (!read.ok) {
    return (
      <>
        <PageHeader title={TITLE} />
        <EmptyState title="The model card can’t be shown">
          data/model-card.json has values that don’t fit: {read.problems.join("; ")}. Nothing from it is shown until that is fixed.
        </EmptyState>
      </>
    );
  }
  const { card } = read;
  return (
    <>
      <PageHeader
        title={TITLE}
        description={
          <>
            Source linking looks for the approved record behind a claim the rules couldn’t place. The model proposes a record and fixed rules decide. We trained a copy of {card.model.name} for that one job; this page records how it did. {card.model.note}
          </>
        }
      />

      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="answer" className="max-w-[70ch]">
          <h2 id="answer" className="font-heading text-2xl text-ink">
            {headline(card)}
          </h2>
          <p className="mt-2 text-base leading-7 text-ink-soft">
            {card.rounds.map(roundSentence).join(" ")} {checkerSentence(card)}
          </p>
          <p className="mt-4 text-base leading-7 text-ink-soft">
            ClaimCheck links with the stock model, or with none, unless someone turns the fine-tuned one on. The second reader, which reads the whole email, always uses the stock model and was not fine-tuned.
          </p>
        </section>
        <section aria-labelledby="reading" className="max-w-[70ch] lg:border-l lg:border-line lg:pl-8">
          <h2 id="reading" className="font-heading text-base text-ink">
            Reading the tests
          </h2>
          <p className="mt-2 text-sm leading-6 text-ink-soft">
            Both models answered the same questions. A claim counts as right when the model names the right record and says correctly whether the claim agrees with it.
          </p>
          <p className="mt-2 text-sm leading-6 text-ink-soft">
            Dots are results and lines are 95% ranges, from resampling whole prompts. When the range of a change includes zero, the test shows no clear difference.
          </p>
        </section>
      </div>

      {card.rounds.map((r) => (
        <RoundSection key={r.name} round={r} />
      ))}

      <SmallModelsSection />

      <CheckerTable checker={card.checker} />

      <div className="mt-14 grid gap-x-12 gap-y-10 border-t border-line-strong pt-8 lg:grid-cols-2">
        <section aria-labelledby="failures">
          <h2 id="failures" className="font-heading text-xl text-ink">
            What went wrong
          </h2>
          <dl className="mt-4 space-y-5 text-[0.9375rem] leading-7">
            {card.failures.map((f) => (
              <div key={f.title}>
                <dt className="font-semibold text-ink">{f.title}</dt>
                <dd className="mt-0.5 max-w-[65ch] text-ink-soft">{f.text}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="limits">
          <h2 id="limits" className="font-heading text-xl text-ink">
            What these numbers can’t tell you
          </h2>
          <ul className="mt-4 max-w-[65ch] list-disc space-y-3 pl-5 text-[0.9375rem] leading-7 text-ink-soft marker:text-muted">
            {card.limits.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
      </div>

      <p className="mt-12 text-sm leading-6 text-ink-soft">
        Last updated {formatDate(card.updated)}.{" "}
        <Link href="/evaluate" className="text-accent underline underline-offset-2">
          How the checker itself scores
        </Link>
      </p>
    </>
  );
}

function RoundSection({ round }: { round: Round }) {
  const id = round.name.toLowerCase().replace(/\W+/g, "-");
  const setup = Object.entries(SETUP_LABEL) as Array<[keyof Round["setup"], string]>;
  return (
    <section aria-labelledby={id} className="mt-14 border-t border-line-strong pt-8">
      <h2 id={id} className="font-heading text-xl text-ink">
        {round.name}: {round.title.charAt(0).toLowerCase() + round.title.slice(1)}
      </h2>
      <p className="mt-2 max-w-[70ch] text-[0.9375rem] leading-7 text-ink-soft">{round.summary}</p>
      <div className="mt-7 grid gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <div>
          <h3 className="font-heading text-base text-ink">Training setup</h3>
          <dl className="mt-3 space-y-3 text-sm leading-6">
            {setup.map(([key, label]) => (
              <div key={key}>
                <dt className="font-label text-[0.8125rem] text-muted">{label}</dt>
                <dd className="text-ink">{round.setup[key] === PENDING ? <Pending /> : round.setup[key]}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="min-w-0">
          <h3 className="mb-4 font-heading text-base text-ink">Claims matched correctly, before and after</h3>
          <ul className="divide-y divide-line">
            {round.comparisons.map((c) => (
              <ComparisonRow key={c.test} comparison={c} />
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function CheckerTable({ checker }: { checker: ModelCard["checker"] }) {
  const cell = (k: number, n: number): ReactNode => (
    <>
      <span className="font-semibold">{((100 * k) / Math.max(1, n)).toFixed(1)}%</span>{" "}
      <span className="text-ink-soft">
        ({k}/{n})
      </span>
      <span className="block text-xs leading-5 text-ink-soft">{formatInterval(wilson(k, n))}</span>
    </>
  );
  return (
    <section aria-labelledby="checker" className="mt-14 border-t border-line-strong pt-8">
      <h2 id="checker" className="font-heading text-xl text-ink">
        Does it make the checker better?
      </h2>
      <p className="mt-2 max-w-[70ch] text-[0.9375rem] leading-7 text-ink-soft">
        Matching records is only a means. This table scores the whole checker on emails with planted mistakes, changing nothing but the models that help it. Test set: {checker.set === PENDING ? <Pending /> : checker.set}.
      </p>
      <div className="mt-6 overflow-x-auto rounded-xl border border-line-strong bg-paper" tabIndex={0} role="region" aria-label="Whole checker scores by model">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-line-strong bg-canvas">
            <tr className="font-label text-xs text-ink-soft [&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
              <th scope="col">What runs</th>
              <th scope="col">Mistakes caught</th>
              <th scope="col">With the expected verdict</th>
              <th scope="col">With the expected reason</th>
              <th scope="col">Correct claims flagged</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {checker.rows.map((r) => (
              <tr key={rowLabel(r)} className="align-top text-ink tabular-nums [&>*]:px-4 [&>*]:py-3">
                <th scope="row" className="max-w-[18rem] font-normal">
                  {rowLabel(r)}
                </th>
                {r.totals === PENDING ? (
                  [0, 1, 2, 3].map((i) => (
                    <td key={i}>
                      <Pending />
                    </td>
                  ))
                ) : (
                  <>
                    <td>{cell(r.totals.caught, r.totals.planted)}</td>
                    <td>{cell(r.totals.verdictMatches, r.totals.planted)}</td>
                    <td>{cell(r.totals.reasonMatches, r.totals.planted)}</td>
                    <td>{cell(r.totals.falseAlarms, r.totals.correct)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 max-w-[80ch] text-sm leading-6 text-ink-soft">
        The smaller figures are 95% ranges. “AI passes” are the extraction and sentence checks the app runs with any model; they and the second reader use the stock model.
      </p>
    </section>
  );
}
