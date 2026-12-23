/**
 * Dev aid for changes that must not alter anything (a refactor, a speed-up): every field of every claim and verdict on every
 * corpus set and demo scenario, compared byte for byte. verdict-snapshot.ts lists readable differences; this proves there are none.
 *   npx tsx scripts/verdict-bytes.ts before.json      … change …      npx tsx scripts/verdict-bytes.ts after.json before.json
 */
import { writeFileSync, readFileSync } from "node:fs";
import { ALL_CORPUS_SETS, loadCorpus } from "@/lib/eval/corpus";
import { scenarios } from "@/data/scenarios";
import { checkEmail } from "@/lib/pipeline";
const out: Record<string, unknown> = {};
const t = performance.now(); let n = 0;
for (const set of ALL_CORPUS_SETS) for (const item of loadCorpus(set)) { out[`${set}/${item.email.id}`] = checkEmail(item.email.email, item.email.campaign); n++; }
for (const s of scenarios) { out[`scenario/${s.id}`] = checkEmail(s.draft, s.campaign); n++; }
console.log(n, "emails", (performance.now() - t).toFixed(0), "ms");
const [file, against] = process.argv.slice(2);
const json = JSON.stringify(out); writeFileSync(file, json);
if (against) console.log(json === readFileSync(against, "utf8") ? "IDENTICAL (byte for byte)" : "DIFFERENT");
