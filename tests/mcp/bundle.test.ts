import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scenarios } from "@/data/scenarios";
import { staticRegistry } from "@/lib/domain/registry";
import { checkDraftTool } from "@/mcp/tools";

/** The one-file server (npm run build:mcp), started by itself in an empty folder: nothing of this repository is near it. */
describe("the bundled MCP server", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "claimcheck-mcp-"));
  const client = new Client({ name: "test", version: "1" });

  beforeAll(async () => {
    execFileSync(process.execPath, ["--import", "tsx", "scripts/build-mcp.ts", folder], { stdio: "pipe" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: ["claimcheck-server.mjs"], cwd: folder }));
  }, 60_000);
  afterAll(async () => {
    await client.close();
    rmSync(folder, { recursive: true });
  });

  it("offers the four read-only tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["claimcheck_approval_status", "claimcheck_check_draft", "claimcheck_lookup_sources", "claimcheck_scope"]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
  });

  it("gives a draft the verdicts the source code gives it", async () => {
    const { campaign, draft } = scenarios.find((s) => s.campaign.audienceSegment)!;
    const { structuredContent } = await client.callTool({ name: "claimcheck_check_draft", arguments: { campaign, draft } });
    const { claims, summary } = checkDraftTool({ campaign, draft }, staticRegistry).structuredContent as { claims: unknown[]; summary: unknown };
    expect(claims.length).toBeGreaterThan(3);
    expect(structuredContent).toMatchObject(JSON.parse(JSON.stringify({ claims, summary })));
  });
});
