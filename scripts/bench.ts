/**
 * Check latency by email length, on this machine:  npm run bench  [-- --json out.json]
 *
 * Bodies are built from the demo emails, so they hold real claims, real mistakes and real suggested fixes (a body of
 * repeated clean sentences would skip the expensive part). Each figure is the fastest of several runs after a warm-up:
 * other work on the machine only ever adds time, so the minimum is the steadiest estimate of the check's own cost.
 */
import { writeFileSync } from "node:fs";
import { scenarios } from "@/data/scenarios";
import { staticRegistry } from "@/lib/domain/registry";
import { extractClaims } from "@/lib/extract";
import { checkEmail } from "@/lib/pipeline";
import { sendWindowReport } from "@/lib/temporal/send-window";

const SIZES = [500, 1_000, 2_000, 5_000, 10_000, 20_000];

/** Fastest run of `fn`: at least 3 runs, then as many as fit the time budget. */
function fastest(fn: () => unknown, budgetMs = 1_500): number {
  let best = Infinity;
  const started = performance.now();
  for (let runs = 0; runs < 3 || performance.now() - started < budgetMs; runs++) {
    const t = performance.now();
    fn();
    best = Math.min(best, performance.now() - t);
  }
  return best;
}

const demo = scenarios[0];
const text = scenarios.map((s) => s.draft.body).join("\n\n");
const bodyOf = (chars: number) => text.repeat(Math.ceil(chars / text.length)).slice(0, chars);

for (let i = 0; i < 40; i++) checkEmail(scenarios[i % scenarios.length].draft, scenarios[i % scenarios.length].campaign);

const typical = scenarios.map((s) => fastest(() => checkEmail(s.draft, s.campaign), 200)).sort((a, b) => a - b);
const windowMs = fastest(() => sendWindowReport(extractClaims(demo.draft, { campaign: demo.campaign }), demo.campaign, staticRegistry));
const sizes = SIZES.map((chars) => {
  const draft = { ...demo.draft, body: bodyOf(chars) };
  const claims = checkEmail(draft, demo.campaign).claims.length;
  return { chars, claims, ms: Number(fastest(() => checkEmail(draft, demo.campaign)).toFixed(2)) };
});

console.log(`Demo emails (${scenarios.length}): median email ${typical[Math.floor(typical.length / 2)].toFixed(1)} ms, slowest ${typical.at(-1)!.toFixed(1)} ms; send-window report ${windowMs.toFixed(1)} ms`);
console.table(sizes);

const out = process.argv[process.argv.indexOf("--json") + 1];
if (process.argv.includes("--json") && out) writeFileSync(out, JSON.stringify({ node: process.version, typical, windowMs, sizes }, null, 2));
