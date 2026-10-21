import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { VerdictChip } from "@/components/verdict";
import { BrandChip } from "@/components/badges";
import { RunEvalButton } from "@/components/evaluate/run-eval-button";
import { ByTypeBars, ConfusionMatrix } from "@/components/evaluate/charts";
import { loadBaselineBeforeM10, loadLatestEval } from "@/lib/eval/load";
import { TARGETS, type EvalReport } from "@/lib/eval/harness";
import { readState } from "@/lib/runtime/store";
import { llmConfigured } from "@/lib/llm/config";
import { cn } from "@/lib/cn";
import type { Verdict } from "@/lib/domain/schemas";

export const metadata: Metadata = { title: "Evaluation" };
export const dynamic = "force-dynamic";

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

function Tile({ label, value, sub, ok }: { label: string; value: string; sub?: string; ok?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-paper p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{value}</p>
      {sub && (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
          {ok !== undefined && <span aria-hidden className={ok ? "text-pass" : "text-escalate"}>{ok ? "✓" : "✗"}</span>}
          {sub}
        </p>
      )}
    </div>
  );
}

function TargetBadge({ ok }: { ok: boolean }) {
  return ok ? <Badge tone="pass">✓ Meets target</Badge> : <Badge tone="escalate">✗ Below target</Badge>;
}

export default async function EvaluatePage({ searchParams }: { searchParams: Promise<{ set?: string }> }) {
  const { set } = await searchParams;
  const latest = loadLatestEval();
  const state = readState();
  const sessions = state.sessions;
  const meanMin = sessions.length ? sessions.reduce((n, s) => n + s.durationMs, 0) / sessions.length / 60000 : null;
  const under5 = sessions.filter((s) => s.durationMs <= TARGETS.reviewMinutes * 60000).length;
  const ratings = state.ratings;
  const meanRating = ratings.length ? ratings.reduce((n, r) => n + r.score, 0) / ratings.length : null;
  const blindAnswers = state.blindTests.flatMap((b) => b.answers);
  const blindAcc = blindAnswers.length ? blindAnswers.filter((a) => a.truth === a.guess).length / blindAnswers.length : null;

  if (!latest) {
    return (
      <>
        <PageHeader eyebrow="Evaluation" title="How well does ClaimCheck catch planted mistakes?" actions={<RunEvalButton />} />
        <EmptyState title="No evaluation results yet">Run the evaluation here or with `npm run eval`.</EmptyState>
      </>
    );
  }
  const { file, origin } = latest;
  const view: "main" | "holdout" | "holdout-b" | "holdout-c" = set === "holdout-c" && file.holdoutC ? "holdout-c" : set === "holdout" && file.holdout ? "holdout" : set === "holdout-b" && file.holdoutB ? "holdout-b" : "main";
  const showHoldout = view !== "main";
  const report: EvalReport = view === "holdout" ? file.holdout! : view === "holdout-b" ? file.holdoutB! : view === "holdout-c" ? file.holdoutC! : file.main;
  const baseline = view === "holdout" ? loadBaselineBeforeM10()?.holdout?.metrics : null;
  const m = report.metrics;
  const catchOk = m.catchRate >= TARGETS.catchRate;
  const missed = report.emails.flatMap((e) => e.planted.filter((p) => !p.caught).map((p) => ({ e, p })));
  const fps = report.emails.flatMap((e) => e.correct.filter((c) => c.falsePositive).map((c) => ({ e, c })));

  return (
    <>
      <PageHeader
        eyebrow="Evaluation"
        title="How well does ClaimCheck catch planted mistakes?"
        description={
          <>
            {file.main.metrics.emails} test emails ({file.main.emails.filter((e) => e.kind !== "control").length} with planted mistakes + {file.main.emails.filter((e) => e.kind === "control").length} clean
            controls), {file.holdout?.metrics.emails ?? 0} holdout emails written after the extractor was
            finished, and {file.holdoutB?.metrics.emails ?? 0} fresh “Holdout B” emails written after the last extractor change. Last run {new Date(file.generatedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })} · {file.mode} mode ·{" "}
            {origin === "runtime" ? "run from this app" : "committed results (npm run eval)"}.
          </>
        }
        actions={
          <>
            <ButtonLink variant="secondary" href="/api/eval?format=csv">
              Export CSV
            </ButtonLink>
            <ButtonLink variant="secondary" href="/api/eval?format=json">
              Export JSON
            </ButtonLink>
            {llmConfigured() && <RunEvalButton llm />}
            <RunEvalButton />
          </>
        }
      />

      <div role="tablist" aria-label="Test set" className="mb-6 inline-flex flex-wrap rounded-lg bg-paper p-1 text-sm ring-1 ring-line">
        {(
          [
            ["main", "/evaluate", `Main corpus (${file.main.metrics.emails})`, true],
            ["holdout-c", "/evaluate?set=holdout-c", `Holdout C (${file.holdoutC?.metrics.emails ?? 0}) — written before the latest fixes`, Boolean(file.holdoutC)],
            ["holdout-b", "/evaluate?set=holdout-b", `Holdout B (${file.holdoutB?.metrics.emails ?? 0}) — fresh, unseen`, Boolean(file.holdoutB)],
            ["holdout", "/evaluate?set=holdout", `Holdout A (${file.holdout?.metrics.emails ?? 0}) — used for iteration`, Boolean(file.holdout)],
          ] as const
        )
          .filter(([, , , ok]) => ok)
          .map(([key, href, label]) => (
            <Link key={key} role="tab" aria-selected={view === key} href={href} className={cn("rounded-md px-4 py-1.5 font-medium", view === key ? "bg-ink text-white" : "text-muted hover:text-ink")}>
              {label}
            </Link>
          ))}
      </div>
      {view === "holdout" && (
        <p className="-mt-3 mb-6 max-w-3xl rounded-lg bg-clarify-soft px-4 py-2 text-sm text-clarify ring-1 ring-clarify-line">
          Holdout A was used to guide one round of generic extractor improvements (M10a), so its current numbers are no longer an unseen-data estimate.
          {baseline && (
            <>
              {" "}
              First run, before that iteration: <strong>{baseline.caught}/{baseline.plantedTotal} caught ({pct(baseline.catchRate)})</strong>, {baseline.falsePositives}/{baseline.correctTotal} false
              positives. See Holdout B for a fresh estimate.
            </>
          )}
        </p>
      )}
      {view === "holdout-b" && (
        <p className="-mt-3 mb-6 max-w-3xl rounded-lg bg-accent-soft px-4 py-2 text-sm text-accent ring-1 ring-accent/30">
          Holdout B was written and committed after the last extractor change and has not been used to tune anything. This is the most honest estimate of performance on new copy.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-4">
        <Card className="lg:col-span-2">
          <CardBody className="flex h-full flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-medium text-ink-soft">Planted mistakes caught — primary measure</p>
              <TargetBadge ok={catchOk} />
            </div>
            <p className="text-6xl font-semibold tracking-tight text-ink">{pct(m.catchRate)}</p>
            <div>
              <div className="relative h-2 rounded-full bg-canvas ring-1 ring-line" aria-hidden>
                <div className="h-2 rounded-full bg-accent" style={{ width: `${m.catchRate * 100}%` }} />
                <div className="absolute -top-1 h-4 w-px bg-ink" style={{ left: `${TARGETS.catchRate * 100}%` }} />
              </div>
              <p className="mt-2 text-xs text-muted">
                {m.caught} of {m.plantedTotal} planted mistakes · target ≥ 85% (marker) · {m.caughtCorrectVerdict}/{m.plantedTotal} ({pct(m.strictRate)}) with the expected verdict
              </p>
            </div>
          </CardBody>
        </Card>
        <Tile label="Results showing source and owner" value={pct(m.provenanceCoverage)} sub={`${m.provenanceComplete}/${m.verdictsTotal} verdicts · target 100%`} ok={m.provenanceCoverage >= 1} />
        <Tile label="False positives on correct claims" value={pct(m.falsePositiveRate)} sub={`${m.falsePositives} of ${m.correctTotal} annotated correct claims flagged`} />
        <Tile label="Correct claims extracted" value={`${m.correctExtracted}/${m.correctTotal}`} sub="Annotated correct claims the extractor found" />
        <Tile label="Unlabeled flags" value={String(m.unlabeledFlags)} sub="Non-PASS claims outside any annotated span" />
        <Tile label="Emails" value={String(m.emails)} sub={`${m.plantedTotal} planted mistakes · ${m.verdictsTotal} claims checked`} />
        <Tile label="Mode" value={file.mode === "mock" ? "Mock" : "LLM"} sub="The verifier is deterministic in every mode" />
      </div>

      {showHoldout && (missed.length > 0 || fps.length > 0) && (
        <Card className="mt-6 border-clarify-line">
          <CardHeader>
            <CardTitle>{view === "holdout-b" ? "Holdout B failure modes (reported, not tuned away)" : "Holdout failure modes"}</CardTitle>
          </CardHeader>
          <CardBody className="grid gap-4 md:grid-cols-2 text-sm">
            <div>
              <p className="mb-1 font-medium text-ink">Missed planted mistakes</p>
              <ul className="space-y-1 text-ink-soft">
                {missed.map(({ e, p }) => (
                  <li key={p.id}>
                    <span className="font-medium">{e.id}</span> — “{p.spans[0].text}” ({p.errorType.replace(/_/g, " ")}) → {p.actual === "MISSED" ? "not extracted" : p.actual}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-1 font-medium text-ink">False positives</p>
              <ul className="space-y-1 text-ink-soft">
                {fps.map(({ e, c }, i) => (
                  <li key={i}>
                    <span className="font-medium">{e.id}</span> — “{c.text}” → {c.actual} ({c.reason})
                  </li>
                ))}
              </ul>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Catch rate by error type</CardTitle>
          </CardHeader>
          <CardBody>
            <ByTypeBars rows={m.byErrorType} target={TARGETS.catchRate} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Expected vs. actual verdict</CardTitle>
          </CardHeader>
          <CardBody>
            <ConfusionMatrix confusion={m.confusion} />
          </CardBody>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Per-email results</CardTitle>
          <p className="mt-1 text-xs text-muted">Expand a row to compare planted mistakes with what ClaimCheck detected.</p>
        </CardHeader>
        <ul className="divide-y divide-line">
          {report.emails.map((e) => {
            const caught = e.planted.filter((p) => p.caught).length;
            const fp = e.correct.filter((c) => c.falsePositive).length;
            return (
              <li key={e.id}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-5 py-3 hover:bg-canvas/70">
                    <span className="w-16 font-mono text-xs text-ink">{e.id}</span>
                    <BrandChip brandId={e.brandId as "w-hotels" | "courtyard"} short />
                    <span className="min-w-0 flex-1 truncate text-sm text-ink">{e.subject}</span>
                    <span className="text-xs text-muted tabular-nums">
                      {e.kind === "control" ? "clean control" : `${caught}/${e.planted.length} caught`} · {fp} FP · {e.claims} claims
                    </span>
                    <span className="flex gap-1">
                      {(["PASS", "CLARIFY", "ESCALATE"] as Verdict[]).map((v) => (
                        <span key={v} className="text-[11px] text-muted tabular-nums">
                          {v[0]}:{e.verdictCounts[v]}
                        </span>
                      ))}
                    </span>
                    <span aria-hidden className="text-muted group-open:rotate-90">▸</span>
                  </summary>
                  <div className="grid gap-4 bg-canvas/50 px-5 py-4 md:grid-cols-2">
                    <div>
                      <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Planted mistakes</p>
                      {e.planted.length === 0 ? (
                        <p className="text-sm text-muted">None — clean control email.</p>
                      ) : (
                        <ul className="space-y-2">
                          {e.planted.map((p) => (
                            <li key={p.id} className="rounded-lg bg-paper p-2.5 text-sm ring-1 ring-line">
                              <p className="flex flex-wrap items-center gap-1.5">
                                <span className={p.caught ? "text-pass" : "text-escalate"}>{p.caught ? "✓ Caught" : "✗ Missed"}</span>
                                <span className="text-xs text-muted">{p.errorType.replace(/_/g, " ")}</span>
                              </p>
                              <p className="mt-1 text-ink">{p.spans.map((s) => `“${s.text}”`).join(", ")}</p>
                              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                                Expected <VerdictChip verdict={p.expectedVerdict} size="sm" /> {p.expectedReason} · Detected{" "}
                                {p.actual === "MISSED" ? <span className="text-escalate">not extracted</span> : <VerdictChip verdict={p.actual} size="sm" />}{" "}
                                {p.actualReasons.join(", ")}
                              </p>
                              <p className="mt-1 text-xs text-muted">{p.note}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Annotated correct claims ({e.correct.length})</p>
                      <ul className="flex flex-wrap gap-1.5">
                        {e.correct.map((c, i) => (
                          <li
                            key={i}
                            className={cn(
                              "rounded-md px-2 py-0.5 text-xs ring-1",
                              c.falsePositive ? "bg-escalate-soft text-escalate ring-escalate-line" : c.extracted ? "bg-paper text-ink ring-line" : "bg-canvas text-muted ring-line",
                            )}
                            title={c.falsePositive ? `False positive: ${c.actual} ${c.reason}` : c.extracted ? "Verified PASS" : "Not extracted"}
                          >
                            {c.falsePositive ? "✗ " : c.extracted ? "✓ " : "○ "}
                            {c.text}
                          </li>
                        ))}
                      </ul>
                      {e.unlabeledFlags.length > 0 && (
                        <p className="mt-2 text-xs text-clarify">Unlabeled flags: {e.unlabeledFlags.map((f) => `“${f.text}” (${f.reasonCode})`).join(", ")}</p>
                      )}
                      <p className="mt-2 text-[11px] text-muted">✓ verified PASS · ✗ false positive · ○ not extracted</p>
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </Card>

      <section className="mt-10" aria-labelledby="human-h">
        <h2 id="human-h" className="text-lg font-semibold text-ink">
          Human study
        </h2>
        <p className="mb-4 text-sm text-muted">Collected in this app during reviews and test sessions (stored in /.runtime; cleared by Reset demo).</p>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardBody className="space-y-2">
              <div className="flex items-start justify-between">
                <p className="text-sm font-medium text-ink">Time to review one email</p>
                {meanMin != null && <TargetBadge ok={meanMin <= TARGETS.reviewMinutes} />}
              </div>
              <p className="text-3xl font-semibold text-ink">{meanMin != null ? `${meanMin.toFixed(1)} min` : "—"}</p>
              <p className="text-xs text-muted">
                {sessions.length ? `Mean of ${sessions.length} timed review(s); ${under5} within 5 min.` : "No timed reviews yet. The timer starts when Step 4 opens and stops at approval."} Target ≤ 5 min.
              </p>
              <ButtonLink href="/review" size="sm" variant="secondary">
                Run a review
              </ButtonLink>
            </CardBody>
          </Card>
          <Card>
            <CardBody className="space-y-2">
              <div className="flex items-start justify-between">
                <p className="text-sm font-medium text-ink">Reviewer usefulness</p>
                {meanRating != null && <TargetBadge ok={meanRating >= TARGETS.usefulness} />}
              </div>
              <p className="text-3xl font-semibold text-ink">{meanRating != null ? `${meanRating.toFixed(1)} / 5` : "—"}</p>
              <p className="text-xs text-muted">{ratings.length ? `${ratings.length} rating(s) after approval.` : "Ratings are collected after each approval."} Target ≥ 4/5.</p>
              {ratings.filter((r) => r.comment).slice(0, 3).map((r) => (
                <p key={r.id} className="border-l-2 border-line pl-2 text-xs text-ink-soft">
                  “{r.comment}” — {r.score}/5
                </p>
              ))}
            </CardBody>
          </Card>
          <Card>
            <CardBody className="space-y-2">
              <div className="flex items-start justify-between">
                <p className="text-sm font-medium text-ink">Brand blind test (W vs Courtyard)</p>
                {blindAcc != null && <TargetBadge ok={blindAcc >= TARGETS.blindTestAccuracy} />}
              </div>
              <p className="text-3xl font-semibold text-ink">{blindAcc != null ? pct(blindAcc) : "—"}</p>
              <p className="text-xs text-muted">
                {blindAnswers.length ? `${blindAnswers.length} guesses from ${state.blindTests.length} session(s).` : "No sessions yet."} Target ≥ 80%.
              </p>
              <div className="flex gap-2">
                <ButtonLink href="/evaluate/blind" size="sm" variant="secondary">
                  Take the blind test
                </ButtonLink>
                <ButtonLink href="/evaluate/rubric" size="sm" variant="ghost">
                  Printable voice rubric
                </ButtonLink>
              </div>
            </CardBody>
          </Card>
        </div>
      </section>
    </>
  );
}
