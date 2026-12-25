/**
 * The browser tests, split into parts that run at the same time: `npm run test:e2e:parallel` (builds first).
 *
 * The specs reset the app's state between tests, so two of them can't share a server. Each part gets its own ports and
 * state folder (see e2e/paths.ts) and still runs its tests one at a time. Extra arguments go to Playwright.
 *
 *   CLAIMCHECK_E2E_PARTS=4 npm run test:e2e:parallel
 */
import { spawn } from "node:child_process";
import { availableParallelism, freemem, totalmem } from "node:os";
import { e2ePort } from "../e2e/paths";

const PORTS_PER_PART = 3; // the app, the app with a model, the fake model server
const GB = 1024 ** 3;

/** A part runs three servers and a browser: allow two cores and 3 GB of free memory for each. */
function defaultParts() {
  const memory = process.platform === "darwin" ? totalmem() : freemem(); // macOS counts its file cache as used
  return Math.max(1, Math.min(8, Math.floor(availableParallelism() / 2), Math.floor(memory / (3 * GB))));
}

const parts = process.env.CLAIMCHECK_E2E_PARTS ? Number(process.env.CLAIMCHECK_E2E_PARTS) : defaultParts();
if (!Number.isInteger(parts) || parts < 1) throw new Error("CLAIMCHECK_E2E_PARTS must be a whole number, 1 or more");

function runPart(part: number) {
  return new Promise<{ part: number; code: number; output: string }>((resolve) => {
    const child = spawn(
      "npx",
      // Fully parallel shares the tests out one by one; otherwise a part gets whole files, and one file is a third of the suite.
      // Playwright empties its output folder when it starts, so each part needs its own.
      ["playwright", "test", "--fully-parallel", `--shard=${part}/${parts}`, `--output=test-results/part-${part}`, ...process.argv.slice(2)],
      {
        env: { ...process.env, CLAIMCHECK_E2E_PORT: String(e2ePort + (part - 1) * PORTS_PER_PART) },
        shell: process.platform === "win32", // npx is a .cmd file there
      },
    );
    let output = "";
    const keep = (chunk: Buffer) => void (output += chunk);
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.on("error", (error) => resolve({ part, code: 1, output: `${output}\n${error}` }));
    child.on("close", (code) => resolve({ part, code: code ?? 1, output }));
  });
}

async function main() {
  const started = Date.now();
  console.log(`Running the browser tests in ${parts} part${parts === 1 ? "" : "s"}…`);
  const results = await Promise.all(
    Array.from({ length: parts }, async (_, i) => {
      const result = await runPart(i + 1);
      console.log(`\n── part ${result.part} of ${parts}: ${result.code === 0 ? "passed" : "FAILED"} ──\n${result.output.trim()}`);
      return result;
    }),
  );
  const failed = results.filter((r) => r.code !== 0).map((r) => r.part);
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`\n${failed.length ? `Failed: part ${failed.join(", ")}` : "All parts passed"} in ${seconds} s.`);
  process.exitCode = failed.length ? 1 : 0;
}

void main();
