import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { studyDir } from "@/lib/runtime/paths";

export interface BlindSession {
  id: string;
  itemIds: string[];
  status: "open" | "completed";
  createdAt: string;
  completedAt?: string;
  studySessionId?: string;
}

const dir = (root?: string) => path.join(studyDir(root), "blind");
const file = (root: string | undefined, id: string) => path.join(dir(root), `${id}.json`);
const validId = (id: string) => /^[0-9a-f-]{36}$/.test(id);

let queue: Promise<unknown> = Promise.resolve();
function serialize<T>(fn: () => T): Promise<T> {
  const result = queue.then(fn);
  queue = result.catch(() => undefined);
  return result;
}

export function readBlindSession(id: string, root?: string): BlindSession | null {
  if (!validId(id)) return null;
  try {
    return JSON.parse(readFileSync(file(root, id), "utf8")) as BlindSession;
  } catch {
    return null;
  }
}

function writeBlindSession(session: BlindSession, root?: string) {
  mkdirSync(dir(root), { recursive: true });
  const target = file(root, session.id);
  const tmp = `${target}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(session, null, 2) + "\n");
  renameSync(tmp, target);
}

export function createBlindSession(
  input: { itemIds: string[]; studySessionId?: string },
  root?: string,
): Promise<BlindSession> {
  return serialize(() => {
    const session: BlindSession = {
      id: randomUUID(),
      itemIds: [...input.itemIds],
      status: "open",
      createdAt: new Date().toISOString(),
      ...(input.studySessionId ? { studySessionId: input.studySessionId } : {}),
    };
    writeBlindSession(session, root);
    return session;
  });
}

export function completeBlindSession(id: string, root?: string): Promise<BlindSession> {
  return serialize(() => {
    const session = readBlindSession(id, root);
    if (!session) throw new Error("Blind session not found");
    if (session.status !== "open") throw new Error("Blind session is already completed or closed");
    session.status = "completed";
    session.completedAt = new Date().toISOString();
    writeBlindSession(session, root);
    return session;
  });
}
