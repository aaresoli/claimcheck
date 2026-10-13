import { describe, expect, it } from "vitest";
import { staticRegistry } from "@/lib/domain/registry";
import { applyOverrides } from "@/lib/runtime/store";
import { emptyState, RuntimeState } from "@/lib/runtime/types";
import { assessSource } from "@/lib/scope/assess";
import { cyDec, cyNov } from "../helpers";

describe("runtime overrides", () => {
  it("empty runtime state validates", () => {
    expect(RuntimeState.safeParse(emptyState()).success).toBe(true);
  });

  it("approving a draft source via override makes it valid without touching /data", () => {
    const state = emptyState();
    state.overrides["SRC-RATE-CYR-KING-2612"] = { status: "approved", note: "test", updatedAt: "2026-11-01T00:00:00Z", by: "Revenue Management" };
    const sources = applyOverrides(staticRegistry.sources, state);
    const s = sources.find((x) => x.id === "SRC-RATE-CYR-KING-2612")!;
    expect(assessSource(s, cyDec).valid).toBe(true);
    expect(staticRegistry.sources.find((x) => x.id === "SRC-RATE-CYR-KING-2612")!.status).toBe("draft");
  });

  it("shortening a window via override can invalidate a source", () => {
    const state = emptyState();
    state.overrides["SRC-RATE-CYR-KING-2611"] = {
      stayWindow: { start: "2026-11-01", end: "2026-11-15" },
      note: "test",
      updatedAt: "2026-11-01T00:00:00Z",
      by: "x",
    };
    const s = applyOverrides(staticRegistry.sources, state).find((x) => x.id === "SRC-RATE-CYR-KING-2611")!;
    expect(assessSource(s, cyNov).stay).toBe("partial");
  });
});
