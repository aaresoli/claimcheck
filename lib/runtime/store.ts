import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { staticRegistry, type Registry } from "@/lib/domain/registry";
import type { Source } from "@/lib/domain/schemas";
import { emptyState, RuntimeState, type ActivityEvent } from "./types";
import { demoNow } from "./sla";

/** Local JSON persistence for demo state. Single-process demo app: read-modify-write is serialized per call. */

const DIR = path.join(process.cwd(), ".runtime");
const FILE = path.join(DIR, "state.json");
export const EVAL_FILE = path.join(DIR, "eval-latest.json");

export function readState(): RuntimeState {
  try {
    const parsed = RuntimeState.safeParse(JSON.parse(readFileSync(FILE, "utf8")));
    return parsed.success ? parsed.data : emptyState();
  } catch {
    return emptyState();
  }
}

function writeState(state: RuntimeState) {
  mkdirSync(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2));
  renameSync(tmp, FILE);
}

let queue: Promise<unknown> = Promise.resolve();

/** Apply a mutation to the runtime state (serialized so concurrent server actions don't clobber each other). */
export function updateState<T>(fn: (state: RuntimeState) => T): Promise<T> {
  const run = queue.then(() => {
    const state = readState();
    const result = fn(state);
    writeState(state);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

/** Log an event on the demo clock (real time + simulated offset), so the log lines up with ticket SLAs. */
export function logActivity(state: RuntimeState, type: string, message: string) {
  const ev: ActivityEvent = { at: new Date(demoNow(state)).toISOString(), type, message };
  state.activity.unshift(ev);
  state.activity = state.activity.slice(0, 200);
}

export function resetState() {
  rmSync(DIR, { recursive: true, force: true });
}

/** Static sources with runtime overrides applied (status/windows edited in the demo). */
export function applyOverrides(sources: Source[], state: RuntimeState): Source[] {
  return sources.map((s) => {
    const o = state.overrides[s.id];
    if (!o) return s;
    return {
      ...s,
      status: o.status ?? s.status,
      publishWindow: o.publishWindow ?? s.publishWindow,
      bookingWindow: o.bookingWindow ?? s.bookingWindow,
      stayWindow: o.stayWindow ?? s.stayWindow,
      lastVerified: o.lastVerified ?? s.lastVerified,
    } as Source;
  });
}

export function effectiveRegistry(state: RuntimeState = readState()): Registry {
  return { ...staticRegistry, sources: applyOverrides(staticRegistry.sources, state) };
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
