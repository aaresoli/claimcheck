import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
/** Set by the app for itself (lib/auth/access.ts), never by a person. */
const INTERNAL = new Set(["CLAIMCHECK_RUNTIME_SESSION_SECRET"]);

function sourceFiles(entry: string): string[] {
  const full = path.join(ROOT, entry);
  if (statSync(full).isDirectory()) return readdirSync(full).filter((f) => f !== "node_modules" && f !== "dist").flatMap((f) => sourceFiles(path.join(entry, f)));
  return /\.(ts|tsx|mts|cjs)$/.test(entry) ? [full] : [];
}

it("every setting the code reads is in the settings tables", () => {
  const files = ["app", "components", "data", "e2e", "lib", "mcp", "scripts", "site", "instrumentation.ts", "next.config.ts", "playwright.config.ts", "proxy.ts"].flatMap(sourceFiles);
  const read = new Set(files.flatMap((f) => readFileSync(f, "utf8").match(/\b(?:CLAIMCHECK_[A-Z0-9_]+[A-Z0-9]|OLLAMA_URL|SITE_REPO_URL|ANTHROPIC_API_KEY)\b/g) ?? []));
  const rows = ["docs/REFERENCE.md", "docs/SECOND_READER.md"].flatMap((f) => readFileSync(path.join(ROOT, f), "utf8").split("\n").filter((line) => line.startsWith("| `")));
  const documented = new Set(rows.flatMap((row) => row.split("|")[1].match(/[A-Z][A-Z0-9_]+/g) ?? []));
  expect(read.size).toBeGreaterThan(20);
  expect([...read].filter((name) => !INTERNAL.has(name) && !documented.has(name)).sort()).toEqual([]);
});
