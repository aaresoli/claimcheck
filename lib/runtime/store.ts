import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { staticRegistry, type Registry } from "@/lib/domain/registry";
import type { Source } from "@/lib/domain/schemas";
import { withoutPending } from "@/data/sources";
import { emptyState, RuntimeState, type ActivityEvent } from "./types";
import { demoNow, rearmClock } from "./clock";
import { runtimeDir } from "./paths";

/** Local JSON persistence for demo state. Single-process demo app: read-modify-write is serialized per call. */

const DIR = () => runtimeDir();
const FILE = () => path.join(DIR(), "state.json");
const PREV_FILE = () => path.join(DIR(), "state.prev.json");
const RECOVERED_FILE = () => path.join(DIR(), "recovered.json");

export interface RecoveryRecord {
  at: string;
  file: string;
  error: string;
}

export function readRecoveryRecord(): RecoveryRecord | null {
  try {
    if (existsSync(RECOVERED_FILE())) {
      return JSON.parse(readFileSync(RECOVERED_FILE(), "utf8"));
    }
  } catch {
    return null;
  }
  return null;
}

/** The saved state can't be trusted, so no verdict or "may this be sent" answer may be given from it. */
export class StateUnavailableError extends Error {
  override name = "StateUnavailableError";
}

const NO_ANSWERS = "so nothing can be checked, approved or changed: a withdrawn record could look approved.";
const UNREADABLE = `ClaimCheck can't read its saved state, ${NO_ANSWERS} Make state.json in the runtime folder readable, then try again.`;
const SET_ASIDE =
  `ClaimCheck's saved state was damaged and set aside, ${NO_ANSWERS} In the runtime folder, copy state.prev.json to state.json ` +
  "(it lacks the last change) and delete recovered.json. Or use Reset demo, which deletes all saved state.";

/** Sets a damaged state file aside. Throws, leaving it in place, when that can't be recorded. */
function handleCorruptState(filePath: string, errorMessage: string) {
  const timestamp = Date.now();
  const corruptFile = path.join(DIR(), `state.corrupt-${timestamp}.json`);
  const record: RecoveryRecord = {
    at: new Date().toISOString(),
    file: corruptFile,
    error: errorMessage,
  };
  // Recorded first: a file moved aside without a record would look like a fresh start.
  writeFileSync(RECOVERED_FILE(), JSON.stringify(record, null, 2));
  try {
    renameSync(filePath, corruptFile);
  } catch {
    // If rename fails, do not throw
  }
}

/** For pages that only display data: an unreadable state shows as empty. Anything that judges uses readStateStrict. */
export function readState(): RuntimeState {
  try {
    return loadState();
  } catch (err) {
    // A failed read (permissions, a busy file) is not corruption: leave the file in place rather than moving good state
    // aside. Only unparseable or invalid content is recovered in loadState.
    console.error("ClaimCheck: could not read runtime state; using an empty state for this request.", err instanceof Error ? err.message : err);
    return emptyState();
  }
}

/**
 * The stored state, for every verdict, "may this be sent" answer and update. Throws StateUnavailableError when the file
 * can't be read, or was damaged and nobody has restored or reset it yet: without its overrides a withdrawn record passes.
 */
export function readStateStrict(): RuntimeState {
  let state: RuntimeState;
  try {
    state = loadState();
  } catch (err) {
    console.error("ClaimCheck: could not read runtime state.", err instanceof Error ? err.message : err);
    throw new StateUnavailableError(UNREADABLE);
  }
  if (existsSync(RECOVERED_FILE())) throw new StateUnavailableError(SET_ASIDE);
  return state;
}

/** Why nothing can be checked right now, in words for a person; null when the state is fine. */
export function stateProblem(): string | null {
  try {
    readStateStrict();
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

/** The stored state, or an empty one when there is none or its content is invalid. Throws when the file can't be read. */
function loadState(): RuntimeState {
  let raw: string;
  try {
    raw = readFileSync(FILE(), "utf8");
  } catch (err) {
    // Only a missing file is a fresh start. (existsSync also says "no" for a folder it may not look into.)
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return emptyState();
    throw err;
  }

  let problem: string;
  try {
    const parsed = RuntimeState.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
    problem = parsed.error.message;
  } catch (err) {
    problem = err instanceof Error ? err.message : String(err);
  }
  handleCorruptState(FILE(), problem);
  return emptyState();
}

function writeState(state: RuntimeState) {
  mkdirSync(DIR(), { recursive: true });
  if (existsSync(FILE())) {
    try {
      copyFileSync(FILE(), PREV_FILE());
    } catch {
      // ignore copy failure
    }
  }
  const tmp = `${FILE()}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2));
  renameSync(tmp, FILE());
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Apply a mutation to the runtime state (serialized so concurrent server actions don't clobber each other). When the
 * stored state can't be read the update fails: saving over it would replace every approval and ticket with an empty state.
 * It also fails after a recovery nobody has dealt with: a second save would replace state.prev.json, the copy to restore.
 */
export function updateState<T>(fn: (state: RuntimeState) => T): Promise<T> {
  const run = queue.then(() => {
    const state = readStateStrict();
    const result = fn(state);
    writeState(state);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

/** Log an event on the demo clock (sample-data clock + simulated offset), so the log lines up with ticket SLAs. */
export function logActivity(state: RuntimeState, type: string, message: string) {
  const ev: ActivityEvent = { at: new Date(demoNow(state)).toISOString(), type, message };
  state.activity.unshift(ev);
  state.activity = state.activity.slice(0, 200);
}

export function resetState() {
  rmSync(DIR(), { recursive: true, force: true });
  rearmClock();
}

/** Static sources with runtime overrides applied (status/windows edited in the demo). */
export function applyOverrides(sources: Source[], state: RuntimeState): Source[] {
  return sources.map((s) => {
    const o = state.overrides[s.id];
    if (!o) return s;
    const status = o.status ?? s.status;
    return {
      ...s,
      // A draft record is titled "… (pending)". Once its owner approves it, a claim that passes against it, the ticket
      // and the registry must not go on calling it pending.
      title: s.status === "draft" && status !== "draft" ? withoutPending(s.title) : s.title,
      status,
      publishWindow: o.publishWindow ?? s.publishWindow,
      bookingWindow: o.bookingWindow ?? s.bookingWindow,
      stayWindow: o.stayWindow ?? s.stayWindow,
      lastVerified: o.lastVerified ?? s.lastVerified,
    } as Source;
  });
}

export function effectiveRegistry(state: RuntimeState = readStateStrict()): Registry {
  return { ...staticRegistry, sources: applyOverrides(staticRegistry.sources, state) };
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
