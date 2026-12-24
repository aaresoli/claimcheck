import type { ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";
import committed from "@/data/small-models.json";
import { formatDate } from "@/lib/dates";
import { PENDING } from "@/lib/model-card";
import {
  accuracy,
  barSentence,
  duration,
  measured,
  neverRun,
  NOT_RUN,
  pct,
  rangeText,
  readSmallModels,
  seconds,
  SETUP_LABEL,
  signed,
  smallModelsHeadline,
  smallModelsSentences,
  type Score,
  type SmallModel,
  type SmallModels,
} from "@/lib/small-models";

const Missing = ({ value }: { value: string }) => <span className="text-muted">{value}</span>;

/** Round 3 on /model, from the raw file, so a broken or half-filled one can be tested as readers would see it. */
export function SmallModelsSection({ raw = committed }: { raw?: unknown }) {
  const read = readSmallModels(raw);
  return (
    <section aria-labelledby="round-3" className="mt-14 border-t border-line-strong pt-8">
      <h2 id="round-3" className="font-heading text-xl text-ink">
        Round 3: small models
      </h2>
      {read.ok ? (
        <Body card={read.card} />
      ) : (
        <div className="mt-6">
          <EmptyState title="Round 3 can’t be shown">data/small-models.json has values that don’t fit: {read.problems.join("; ")}. Nothing from it is shown until that is fixed.</EmptyState>
        </div>
      )}
    </section>
  );
}

function Body({ card }: { card: SmallModels }) {
  const setup = Object.entries(SETUP_LABEL) as Array<[keyof SmallModels["setup"], string]>;
  return (
    <>
      <p className="mt-2 max-w-[70ch] text-[0.9375rem] leading-7 text-ink-soft">{card.summary}</p>
      <div className="mt-5 max-w-[70ch]">
        <h3 className="font-heading text-lg text-ink">{smallModelsHeadline(card)}</h3>
        <p className="mt-1 text-[0.9375rem] leading-7 text-ink-soft">{[...smallModelsSentences(card), barSentence(card)].join(" ")}</p>
      </div>

      <div className="mt-7 grid gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <div>
          <h3 className="font-heading text-base text-ink">Training setup</h3>
          <dl className="mt-3 space-y-3 text-sm leading-6">
            {setup.map(([key, label]) => (
              <div key={key}>
                <dt className="font-label text-[0.8125rem] text-muted">{label}</dt>
                <dd className="text-ink">{card.setup[key] === PENDING ? <Missing value={PENDING} /> : card.setup[key]}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="min-w-0">
          <h3 className="font-heading text-base text-ink">Claims matched correctly on the two locked tests, by model size</h3>
          <SizeChart card={card} />
          <Changes card={card} />
        </div>
      </div>

      <Scores card={card} />

      <h3 className="mt-9 font-heading text-base text-ink">What this doesn’t show</h3>
      <ul className="mt-3 max-w-[70ch] list-disc space-y-2 pl-5 text-[0.9375rem] leading-7 text-ink-soft marker:text-muted">
        {card.limits.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <p className="mt-4 text-sm leading-6 text-ink-soft">Round 3 last updated {formatDate(card.updated)}.</p>
    </>
  );
}

const TOP = 14;
const PLOT = 208;
/** Half the gap between a size's two dots, so their range lines never lie on top of each other. */
const APART = 8;

/** The tightest of four scales that still holds every dot and range line. */
function scaleFor(scores: Score[]) {
  const lowest = Math.min(100, ...scores.flatMap((s) => [s.range[0], accuracy(s)]));
  const [low, step] = ([[90, 2], [80, 5], [50, 10]] as const).find(([from]) => lowest >= from) ?? ([0, 25] as const);
  return { low, ticks: Array.from({ length: (100 - low) / step + 1 }, (_, i) => low + i * step), y: (v: number) => TOP + (PLOT * (100 - v)) / (100 - low) };
}

const say = (s: string | Score) => (measured(s) ? pct(accuracy(s)) : s);

/** Accuracy by model size on a log scale. Widths are percentages and heights pixels, so the type keeps its size on a phone. */
function SizeChart({ card }: { card: SmallModels }) {
  const { reference } = card;
  const skipped = card.models.filter(neverRun);
  // If nothing ran, the sizes stay on the axis so there is one to draw.
  const models = skipped.length < card.models.length ? card.models.filter((m) => !neverRun(m)) : card.models;
  const all = [reference.tests.pooled, ...models.flatMap((m) => [m.stock.pooled, m.tuned.pooled])].filter(measured);
  const { low, ticks, y } = scaleFor(all);
  const smallest = Math.min(...models.map((m) => m.paramsB));
  const x = (paramsB: number) => `${(9 + (82 * Math.log(paramsB / smallest)) / Math.log(reference.paramsB / smallest)).toFixed(2)}%`;
  const ref = reference.tests.pooled;
  const label = `Accuracy by model size, on a scale from ${low} to 100%. ${models.map((m) => `${m.name}: stock ${say(m.stock.pooled)}, fine-tuned ${say(m.tuned.pooled)}`).join(". ")}. ${reference.name}: stock ${say(ref)}.${models === card.models ? "" : ` Not run: ${skipped.map((m) => m.name).join(", ")}.`} The table below has the same numbers.`;
  return (
    <figure className="mt-4">
      <div className="grid grid-cols-[2.5rem_minmax(0,1fr)]">
        <div aria-hidden className="relative font-label text-xs text-muted tabular-nums">
          {ticks.map((t) => (
            <span key={t} className="absolute right-2 -translate-y-1/2" style={{ top: y(t) }}>
              {t}%
            </span>
          ))}
        </div>
        <svg role="img" aria-label={label} className="block w-full overflow-visible" height={TOP + PLOT + 30}>
          {ticks.map((t) => (
            <line key={t} x1="0" x2="100%" y1={y(t)} y2={y(t)} className="stroke-line" />
          ))}
          {measured(ref) && <line x1="0" x2="100%" y1={y(accuracy(ref))} y2={y(accuracy(ref))} strokeDasharray="5 4" className="stroke-accent" />}
          {models.map((m) => {
            const [stock, tuned] = [m.stock.pooled, m.tuned.pooled];
            return (
              <svg key={m.name} x={x(m.paramsB)} className="overflow-visible">
                {measured(stock) && measured(tuned) && <line x1={-APART} x2={APART} y1={y(accuracy(stock))} y2={y(accuracy(tuned))} className="stroke-control" />}
                {measured(stock) && <Dot x={-APART} score={stock} y={y} name={`${m.name}, stock`} />}
                {measured(tuned) && <Dot x={APART} score={tuned} y={y} name={`${m.name}, fine-tuned`} filled />}
                {!measured(tuned) && (
                  <text y={measured(stock) && y(accuracy(stock)) > TOP + PLOT / 2 ? TOP + PLOT * 0.4 : TOP + PLOT - 8} textAnchor="middle" className="fill-muted font-label text-xs">
                    {tuned}
                  </text>
                )}
                <SizeLabel paramsB={m.paramsB} />
              </svg>
            );
          })}
          <svg x={x(reference.paramsB)} className="overflow-visible">
            {measured(ref) && <Dot x={0} score={ref} y={y} name={`${reference.name}, stock`} />}
            <SizeLabel paramsB={reference.paramsB} />
          </svg>
        </svg>
      </div>
      <figcaption className="mt-2 text-sm leading-6 text-ink-soft">
        <span className="flex flex-wrap gap-x-5">
          <Key text="Stock">
            <circle cx="12" cy="8" r="5" strokeWidth="2" className="fill-paper stroke-accent" />
          </Key>
          <Key text="Fine-tuned">
            <circle cx="12" cy="8" r="5" strokeWidth="2" className="fill-accent stroke-accent" />
          </Key>
          <Key text="95% range">
            <line x1="12" x2="12" y1="0" y2="16" strokeWidth="2" className="stroke-accent" />
          </Key>
          <Key text={`Stock ${reference.name}, ${say(ref)}`}>
            <line x1="0" x2="24" y1="8" y2="8" strokeDasharray="5 4" className="stroke-accent" />
          </Key>
        </span>
        Sizes are in billions of parameters.{models !== card.models && ` Not run: ${skipped.map((m) => m.name).join(", ")}.`}{low > 0 && ` The scale starts at ${low}%, not 0.`}
      </figcaption>
    </figure>
  );
}

function Dot({ x, score, y, name, filled }: { x: number; score: Score; y: (v: number) => number; name: string; filled?: boolean }) {
  const [low, high] = score.range;
  return (
    <g>
      <title>{`${name}: ${pct(accuracy(score))}, 95% range ${low.toFixed(1)} to ${pct(high)}`}</title>
      <line x1={x} x2={x} y1={y(low)} y2={y(high)} strokeWidth="2" className="stroke-accent" />
      <circle cx={x} cy={y(accuracy(score))} r="5" strokeWidth="2" className={filled ? "fill-accent stroke-accent" : "fill-paper stroke-accent"} />
    </g>
  );
}

const SizeLabel = ({ paramsB }: { paramsB: number }) => (
  <text y={TOP + PLOT + 22} textAnchor="middle" className="fill-ink font-label text-xs">
    {paramsB}B
  </text>
);

const Key = ({ text, children }: { text: string; children: ReactNode }) => (
  <span className="inline-flex items-center gap-2">
    <svg aria-hidden width="24" height="16" className="shrink-0">
      {children}
    </svg>
    {text}
  </span>
);

/** What training changed and what gap is left, for each size with a range to show. */
function Changes({ card }: { card: SmallModels }) {
  const reference = card.reference.tests.pooled;
  const rows = card.models.flatMap((m) => {
    const { stock, tuned } = { stock: m.stock.pooled, tuned: m.tuned.pooled };
    if (!measured(tuned)) return [];
    const change = (from: string | Score, range: SmallModel["changeRange"]["pooled"]) =>
      measured(from) && measured(range) ? `${signed(accuracy(tuned) - accuracy(from))} points (95% range ${rangeText(range)})` : !measured(from) ? from : measured(range) ? PENDING : range;
    return [{ name: m.name, trained: change(stock, m.changeRange.pooled), gap: change(reference, m.againstReference.changeRange.pooled) }];
  });
  if (!rows.length) return null;
  return (
    <dl className="mt-4 space-y-2 text-sm leading-6 tabular-nums">
      {rows.map((r) => (
        <div key={r.name}>
          <dt className="font-semibold text-ink">{r.name}</dt>
          <dd className="text-ink-soft">
            Change from training: {r.trained}. Against the stock {card.reference.paramsB}B model: {r.gap}.
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Scores({ card }: { card: SmallModels }) {
  const { reference } = card;
  const rows = [
    ...card.models.filter((m) => !neverRun(m)).flatMap((m) => [
      { name: `${m.name}, stock`, tests: m.stock, speed: null, training: "none" },
      { name: `${m.name}, fine-tuned`, tests: m.tuned, speed: m.speed, training: measured(m.trainMinutes) ? duration(m.trainMinutes) : m.trainMinutes },
    ]),
    { name: `${reference.name}, stock`, tests: reference.tests, speed: reference.speed, training: "none" },
  ];
  const score = (s: string | Score) =>
    measured(s) ? (
      <>
        <span className="font-semibold">{pct(accuracy(s))}</span>{" "}
        <span className="text-ink-soft">
          ({s.right}/{s.claims})
        </span>
        <span className="block text-xs leading-5 text-ink-soft">
          {s.range[0].toFixed(1)}–{pct(s.range[1])}
        </span>
      </>
    ) : (
      <Missing value={s} />
    );
  const accepted = (s: string | Score) => (measured(s) ? `${s.wrongAccepted.accepted} of ${s.wrongAccepted.of}` : s);
  return (
    <>
      <div className="mt-9 overflow-x-auto rounded-xl border border-line-strong bg-paper" tabIndex={0} role="region" aria-label="Small model scores">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b border-line-strong bg-canvas">
            <tr className="font-label text-xs text-ink-soft [&>th]:px-4 [&>th]:py-2.5 [&>th]:font-medium">
              <th scope="col">Model</th>
              <th scope="col">Both locked tests</th>
              <th scope="col">This project’s emails</th>
              <th scope="col">Wrong claims accepted</th>
              <th scope="col">Time per prompt</th>
              <th scope="col">Training time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {card.models.filter(neverRun).map((m) => (
              <tr key={m.name} className="[&>*]:px-4 [&>*]:py-3">
                <th scope="row" className="font-normal text-ink">
                  {m.name}
                </th>
                <td colSpan={5}>
                  <Missing value="planned but not run" />
                </td>
              </tr>
            ))}
            {rows.map((r) => (
              <tr key={r.name} className="align-top text-ink tabular-nums [&>*]:px-4 [&>*]:py-3">
                <th scope="row" className="max-w-[14rem] font-normal">
                  {r.name}
                </th>
                <td>
                  {score(r.tests.pooled)}
                  {(measured(r.tests.multi) || measured(r.tests.hard)) && (
                    <span className="block text-xs leading-5 text-ink-soft">
                      Multi-step {say(r.tests.multi)}, hard {say(r.tests.hard)}
                    </span>
                  )}
                </td>
                <td>{score(r.tests.project)}</td>
                <td>
                  {!measured(r.tests.pooled) && r.tests.pooled === r.tests.project ? (
                    <Missing value={r.tests.pooled} />
                  ) : (
                    <>
                      Locked: {accepted(r.tests.pooled)}
                      <span className="block">Emails: {accepted(r.tests.project)}</span>
                    </>
                  )}
                </td>
                <td>
                  {r.speed === null ? (
                    <Missing value="not recorded" />
                  ) : !measured(r.speed) ? (
                    <Missing value={r.speed} />
                  ) : (
                    <>
                      {seconds(r.speed.secondsPerPrompt)}
                      {measured(r.speed.tokensPerSecond) && <span className="block text-xs leading-5 text-ink-soft">{Math.round(r.speed.tokensPerSecond)} tokens a second</span>}
                    </>
                  )}
                </td>
                <td>{r.training === PENDING || r.training === NOT_RUN || r.training === "none" ? <Missing value={r.training} /> : r.training}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 max-w-[80ch] text-sm leading-6 text-ink-soft">The smaller percentages under each score are its 95% range. A wrong claim accepted is one the model said agrees with a record when it doesn’t.</p>
    </>
  );
}
