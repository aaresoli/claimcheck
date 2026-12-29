import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyAllSafeFixesAction, checkAction, claimLibraryAction, generateAction, requestAllFromOwnersAction, scopeAction } from "@/app/actions/review";
import { impactPreviewAction, resetDemoAction } from "@/app/actions/registry";
import { rolloutAction } from "@/app/actions/rollout";
import { GET as approvalRoute } from "@/app/api/v1/approvals/[hash]/route";
import { POST as lookupRoute } from "@/app/api/v1/approvals/lookup/route";
import { POST as checkRoute } from "@/app/api/v1/check/route";
import { POST as monitorRoute } from "@/app/api/v1/monitor/run/route";
import { POST as scopeRoute } from "@/app/api/v1/scope/route";
import { GET as recallRoute } from "@/app/api/recall/route";
import { scenarios } from "@/data/scenarios";
import { runtimeDir } from "@/lib/runtime/paths";
import { readState, resetState, StateUnavailableError, stateProblem, updateState } from "@/lib/runtime/store";
import { approvalStatusTool, checkDraftTool, lookupSourcesTool, scopeTool } from "@/mcp/tools";
import { asPersona } from "../helpers";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

/** Without the saved state a withdrawn record looks approved, so nothing may be judged from an empty one. */
const { campaign, draft } = scenarios.find((s) => s.id === "w-holiday-clean")!;
const WITHDRAWN = "SRC-OFF-WRV-HOLIDAY";
const HASH = "0".repeat(64);
const DIR = runtimeDir();
const FILE = path.join(DIR, "state.json");
const intent = { sendDate: campaign.sendDate, propertyId: campaign.propertyId };

const post = (body?: unknown) => new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body) });
const check = () => checkRoute(post({ campaign, draft }));
const approvable = async () => ((await (await check()).json()) as { summary: { approvable: boolean } }).summary.approvable;

const routes: Record<string, () => Response | Promise<Response>> = {
  check,
  scope: () => scopeRoute(post({ campaign })),
  approval: () => approvalRoute(new Request(`http://localhost/api?sendDate=${intent.sendDate}&propertyId=${intent.propertyId}&segment=members`), { params: Promise.resolve({ hash: HASH }) }),
  lookup: () => lookupRoute(post({ draft, ...intent, segment: "members" })),
  monitor: () => monitorRoute(post()),
  recall: () => recallRoute(new Request("http://localhost/api/recall")),
};
const tools: Record<string, () => { isError?: boolean; structuredContent: unknown }> = {
  scope: () => scopeTool({ campaign }),
  lookup: () => lookupSourcesTool({ campaign, claimType: "offer" }),
  check: () => checkDraftTool({ campaign, draft }),
  approval: () => approvalStatusTool({ textSha256: HASH, ...intent, audienceSegment: { kind: "members" } }),
};
const window = { start: "2026-01-01", end: "2026-12-31" };
const actions: Record<string, () => Promise<unknown>> = {
  scope: () => scopeAction(campaign),
  generate: () => generateAction({ campaign, risk: null, useLlm: false }),
  "claim library": () => claimLibraryAction({ campaign }),
  check: () => checkAction({ campaign, draft, useLlm: false }),
  "apply all fixes": () => applyAllSafeFixesAction({ campaign, draft }),
  "request all": () => requestAllFromOwnersAction({ campaign, draft }),
  rollout: () => rolloutAction({ template: draft, base: campaign, propertyIds: [campaign.propertyId] }),
  "impact preview": () => impactPreviewAction({ sourceId: WITHDRAWN, status: "retired", publishWindow: window, bookingWindow: null, stayWindow: null, note: "" }),
};

const unreadable = () => {
  // A folder in the file's place makes every read fail, on any system and for any user.
  renameSync(FILE, `${FILE}.aside`);
  mkdirSync(FILE);
};
const damaged = () => writeFileSync(FILE, "{ not json");

beforeEach(async () => {
  resetState();
  asPersona("rev-brand");
  vi.spyOn(console, "error").mockImplementation(() => {});
  await updateState(() => {});
  expect(await approvable()).toBe(true);
  await updateState((st) => {
    st.overrides[WITHDRAWN] = { status: "retired", note: "withdrawn", updatedAt: "2026-10-30T00:00:00.000Z", by: "Owner" };
  });
  expect(await approvable()).toBe(false);
});
afterEach(() => {
  asPersona(null);
  vi.restoreAllMocks();
  resetState();
});

describe.each([
  ["can't be read", unreadable],
  ["was damaged", damaged],
])("when the saved state %s", (_, breakIt) => {
  // The second round covers a damaged file that an earlier request has already set aside.
  it.each(Object.keys(routes))("the %s route answers 503", async (name) => {
    breakIt();
    for (let round = 0; round < 2; round++) {
      const res = await routes[name]();
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "state_unavailable", message: stateProblem() });
    }
  });

  it.each(Object.keys(tools))("the %s MCP tool answers with an error", (name) => {
    breakIt();
    for (let round = 0; round < 2; round++) {
      const res = tools[name]();
      expect(res.isError).toBe(true);
      expect(res.structuredContent).toEqual({ error: "state_unavailable", message: stateProblem() });
    }
  });

  it.each(Object.keys(actions))("the %s action fails", async (name) => {
    breakIt();
    await expect(actions[name]()).rejects.toThrow(StateUnavailableError);
    await expect(actions[name]()).rejects.toThrow(StateUnavailableError);
  });

  it("pages still read an empty state, and Reset demo clears the problem", async () => {
    breakIt();
    expect(readState().overrides).toEqual({});
    expect(stateProblem()).toMatch(/withdrawn record/);
    await resetDemoAction();
    expect(stateProblem()).toBeNull();
    expect((await check()).status).toBe(200);
  });
});

it("after damage no update is saved, so state.prev.json can be restored as the message says", async () => {
  await updateState(() => {}); // the withdrawal is now in state.prev.json too
  const prev = readFileSync(path.join(DIR, "state.prev.json"), "utf8");
  damaged();
  await expect(updateState(() => {})).rejects.toThrow(/state\.prev\.json/);
  await expect(updateState(() => {})).rejects.toThrow(/recovered\.json/);
  expect(readFileSync(path.join(DIR, "state.prev.json"), "utf8")).toBe(prev);

  copyFileSync(path.join(DIR, "state.prev.json"), FILE);
  expect((await check()).status).toBe(503); // recovered.json is still there
  rmSync(path.join(DIR, "recovered.json"));
  expect(await approvable()).toBe(false);
});

it("a damaged file stays in place when the recovery can't be recorded", () => {
  damaged();
  mkdirSync(path.join(DIR, "recovered.json"));
  expect(readState().overrides).toEqual({});
  expect(readFileSync(FILE, "utf8")).toBe("{ not json");
  expect(stateProblem()).not.toBeNull();
});
