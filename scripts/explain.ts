/**
 * npx tsx scripts/explain.ts <email-id> [...] — print every extracted claim and its verdict for corpus emails
 * (developer debugging aid; does not change results).
 */
import { loadCorpus, type CorpusSet } from "@/lib/eval/corpus";
import { checkEmail } from "@/lib/pipeline";

const sets: CorpusSet[] = ["main", "holdout", "holdout-b", "holdout-c"];
const all = sets.flatMap((s) => loadCorpus(s));
for (const id of process.argv.slice(2)) {
  const item = all.find((x) => x.email.id === id);
  if (!item) {
    console.log(`${id}: not found`);
    continue;
  }
  const { claims, verdicts } = checkEmail(item.email.email, item.email.campaign);
  console.log(`\n== ${id}`);
  claims.forEach((c, i) => {
    const v = verdicts[i];
    console.log(`  [${c.part}] "${c.text}" ${c.claimType} ${JSON.stringify(c.value)} -> ${v.result} ${v.reasonCode}`);
  });
}
