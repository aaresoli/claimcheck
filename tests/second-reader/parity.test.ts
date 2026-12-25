import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { staticRegistry } from "@/lib/domain/registry";
import { loadCorpus } from "@/lib/eval/corpus";
import { linkHeader, linkUserMessage, LINK_SYSTEM_PROMPT, TUNED_LINK_REPLY, TUNED_LINK_SYSTEM_PROMPT } from "@/lib/llm/link";
import { SECOND_READER_SYSTEM_PROMPT, secondReaderMessages } from "@/lib/second-reader/prompt";
import { readerInput } from "@/lib/second-reader/records";
import golden from "../fixtures/second-reader/golden.json";
import { innCampaign, linkRegistry } from "../link/fixture";
import { goldenCatalog, goldenInput, goldenStatements } from "./fixture";

/**
 * The app must ask each model exactly what the evaluation asked it, or the published scores describe something else. The
 * golden file was written by the evaluation's own Python. A failure here means a prompt changed: score it again before
 * accepting the change.
 */
describe("prompt parity with the evaluation", () => {
  it("asks the second reader word for word what was scored", () => {
    expect(secondReaderMessages(goldenInput())).toEqual(golden.reader);
  });

  it("asks the fine-tuned linking model in the layout and with the prompt it was trained on", () => {
    const user = linkUserMessage(linkHeader(goldenCatalog(), innCampaign, linkRegistry), goldenStatements, 1, TUNED_LINK_REPLY);
    expect([
      { role: "system", content: TUNED_LINK_SYSTEM_PROMPT },
      { role: "user", content: user },
    ]).toEqual(golden.link);
    // The app's own linking prompt plus three rules, nothing else.
    expect(TUNED_LINK_SYSTEM_PROMPT.startsWith(`${LINK_SYSTEM_PROMPT}\n\nMore rules:\n`)).toBe(true);
  });

  it("does not tell the stock second reader it was trained for this", () => {
    expect(SECOND_READER_SYSTEM_PROMPT).not.toMatch(/fine-?tuned|trained/i);
  });
});

/**
 * The same comparison over whole test sets, against the live evaluation folder: opt-in, because that folder is not part of
 * this repo. CLAIMCHECK_MATCHING_DIR names it. Sets R and S are never read here.
 */
const dir = process.env.CLAIMCHECK_MATCHING_DIR?.trim();
describe.skipIf(!dir || !existsSync(path.join(dir, "auditor", "format.py")))("prompt parity with the live evaluation folder", () => {
  it.each(["m", "n", "o", "p", "q"] as const)("set %s: same prompt for every email", (set) => {
    const tmp = mkdtempSync(path.join(tmpdir(), "cc-parity-"));
    try {
      const rows = path.join(tmp, "rows.jsonl");
      execFileSync(process.execPath, ["--import", "tsx", path.join(dir!, "auditor", "export.ts"), `data/corpus/holdout-${set}`, rows], { stdio: "ignore" });
      const code = "import sys,json; sys.dont_write_bytecode=True; sys.path.insert(0,sys.argv[1]); import format as F; print(json.dumps({r['id']: F.messages(r) for r in map(json.loads, open(sys.argv[2]))}))";
      const out = execFileSync("python3", ["-c", code, path.join(dir!, "auditor"), rows], { encoding: "utf8", maxBuffer: 1e8 });
      // One deliberate difference: the export's renovation rule quotes a phrase that Holdout K plants as a mistake, and the
      // app may not (tests/eval/anti-overfitting.test.ts), so the app says "renovated".
      const theirs = JSON.parse(out.replaceAll('\\"newly renovated\\"', '\\"renovated\\"')) as Record<string, unknown>;
      const emails = loadCorpus(`holdout-${set}`);
      expect(Object.keys(theirs)).toHaveLength(emails.length);
      for (const { email } of emails) expect(secondReaderMessages(readerInput(email.email, email.campaign, staticRegistry)), email.id).toEqual(theirs[`${set}-${email.id}`]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 60_000);

  it("the fine-tuned model's prompt is the training file, to the byte", () => {
    expect(TUNED_LINK_SYSTEM_PROMPT).toBe(readFileSync(path.join(dir!, "system-prompt-hard.txt"), "utf8"));
  });
});
