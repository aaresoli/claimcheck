import { createHash } from "node:crypto";
import type { AuditRecord } from "@/lib/runtime/types";

/**
 * Tamper-evident audit trail. Each approval record is sealed with a SHA-256 over its own content plus the previous
 * record's hash, so the records form a chain: editing, deleting or reordering any past record breaks every link after
 * it, and `verifyChain` says where. (Production would add a write-once store; the chain makes edits detectable, the
 * store makes them impossible.)
 */

export const GENESIS = "0".repeat(64);

/** JSON with object keys sorted at every level, so the same record always serializes to the same bytes. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
    return `{${entries
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The hash a record must carry: its content without `recordHash`, including the link to the previous record. */
export function recordDigest(record: AuditRecord): string {
  const { recordHash: _omit, ...content } = record;
  return createHash("sha256").update(canonicalJson(content)).digest("hex");
}

/** Link a new record to the chain head (newest existing record's hash, or GENESIS). */
export function sealAudit(record: AuditRecord, prevHash: string): AuditRecord {
  const linked = { ...record, prevHash };
  return { ...linked, recordHash: recordDigest(linked) };
}

export interface ChainCheck {
  ok: boolean;
  /** Sealed records checked. */
  length: number;
  /** Records written before sealing existed (not part of the chain). */
  legacy: number;
  /** Hash of the newest record (the chain head). */
  head: string | null;
  brokenAt?: { id: string; reason: "content_changed" | "link_broken" | "unsealed_in_chain" };
}

/** Verify the chain. `audits` is newest-first, as stored. */
export function verifyChain(audits: AuditRecord[]): ChainCheck {
  const oldestFirst = [...audits].reverse();
  let prev = GENESIS;
  let length = 0;
  let legacy = 0;
  let started = false;
  for (const a of oldestFirst) {
    if (!a.recordHash) {
      if (started) return { ok: false, length, legacy, head: prev, brokenAt: { id: a.id, reason: "unsealed_in_chain" } };
      legacy += 1;
      continue;
    }
    started = true;
    if (a.prevHash !== prev) return { ok: false, length, legacy, head: prev, brokenAt: { id: a.id, reason: "link_broken" } };
    if (recordDigest(a) !== a.recordHash) return { ok: false, length, legacy, head: prev, brokenAt: { id: a.id, reason: "content_changed" } };
    prev = a.recordHash;
    length += 1;
  }
  return { ok: true, length, legacy, head: length ? prev : null };
}
