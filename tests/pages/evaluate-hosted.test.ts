import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { EvalFile } from "@/lib/eval/load";

const state = vi.hoisted(() => ({ hosted: null as unknown }));
vi.mock("@/lib/eval/load", async (original) => ({ ...await original<typeof import("@/lib/eval/load")>(), loadHostedEval: () => state.hosted }));
import EvaluatePage from "@/app/evaluate/page";

function visibleText(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(visibleText).join(" ");
  if (!node || typeof node !== "object" || !("props" in node)) return "";
  const props = (node as { props: Record<string, unknown> }).props;
  return [props.title, props.label, props.description, props.children].map(visibleText).join(" ");
}

describe("hosted evaluation tab", () => {
  it("shows the exact command when no hosted result exists", async () => {
    state.hosted = null;
    const tree = await EvaluatePage({ searchParams: Promise.resolve({ mode: "hosted" }) });
    expect(visibleText(tree)).toContain("ANTHROPIC_API_KEY=… npm run eval -- --llm");
  });
  it("shows mode, model, date and mock comparison when hosted result exists", async () => {
    const mock = JSON.parse(readFileSync(path.join(process.cwd(), "eval-results", "latest.json"), "utf8")) as EvalFile;
    state.hosted = { ...mock, mode: "llm", model: "test-hosted-model", generatedAt: "2026-10-30T12:00:00.000Z" };
    const tree = await EvaluatePage({ searchParams: Promise.resolve({ mode: "hosted" }) });
    const serialized = visibleText(tree);
    expect(serialized).toContain("test-hosted-model");
    expect(serialized).toContain("Mock versus hosted model");
    expect(serialized).toContain("Oct 30, 2026");
  });
});
