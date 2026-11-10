import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { AuditRecord } from "@/lib/runtime/types";
import { runtimeDir } from "@/lib/runtime/paths";

/**
 * Tamper-evident audit trail with keyed authentication (HMAC-SHA-256).
 * Each approval record is sealed with a SHA-256 over its own content plus the previous
 * record's hash, and signed with HMAC-SHA-256 using an audit key.
 * Editing, deleting or reordering past records breaks hash links or digest checks;
 * recomputing all hashes without the key is caught by the MAC check.
 */

export const GENESIS = "0".repeat(64);

const AUDIT_KEY_FILE = () => path.join(runtimeDir(), "audit-key");
/** Used only when the key file can't be written (read-only disk), so the key stays stable for this process. */
let memoryKey: string | null = null;

/**
 * Audit key: retrieved from env CLAIMCHECK_AUDIT_KEY or persisted to <runtime dir>/audit-key (0o600; .runtime unless CLAIMCHECK_RUNTIME_DIR is set).
 * In production this key would live in a key-management service (KMS), not on local disk.
 */
export function getAuditKey(): string {
  const envKey = process.env.CLAIMCHECK_AUDIT_KEY;
  if (envKey && envKey.trim().length > 0) {
    return envKey.trim();
  }
  try {
    if (existsSync(AUDIT_KEY_FILE())) {
      return readFileSync(AUDIT_KEY_FILE(), "utf8").trim();
    }
  } catch {
    // Proceed to generate if reading fails
  }
  if (memoryKey) return memoryKey;
  const generated = randomBytes(32).toString("hex");
  try {
    mkdirSync(path.dirname(AUDIT_KEY_FILE()), { recursive: true });
    writeFileSync(AUDIT_KEY_FILE(), generated, { mode: 0o600, encoding: "utf8" });
  } catch {
    // Read-only disk: keep the key in memory so records signed by this process still verify.
    memoryKey = generated;
  }
  return generated;
}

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

/** Canonical bytes for a record: omits recordHash and recordMac so both cover the exact same canonical bytes. */
export function recordCanonicalBytes(record: AuditRecord): string {
  const { recordHash: _omitHash, recordMac: _omitMac, ...content } = record;
  return canonicalJson(content);
}

/** The SHA-256 digest of the record's canonical bytes including prevHash. */
export function recordDigest(record: AuditRecord): string {
  return createHash("sha256").update(recordCanonicalBytes(record)).digest("hex");
}

/** The HMAC-SHA-256 MAC of the record's canonical bytes using the audit key. */
export function recordMac(record: AuditRecord, key: string = getAuditKey()): string {
  return createHmac("sha256", key).update(recordCanonicalBytes(record)).digest("hex");
}

/** Link a new record to the chain head (newest existing record's hash, or GENESIS), signed with HMAC. */
export function sealAudit(record: AuditRecord, prevHash: string, key: string = getAuditKey()): AuditRecord {
  const linked = { ...record, prevHash };
  const hash = recordDigest(linked);
  const mac = recordMac(linked, key);
  return { ...linked, recordHash: hash, recordMac: mac };
}

export interface ChainCheck {
  ok: boolean;
  /** Sealed records checked. */
  length: number;
  /** Records written before sealing existed (not part of the chain). */
  legacy: number;
  /** Records with valid hash but no recordMac (written before keyed signing). */
  unkeyed: number;
  /** Hash of the newest record (the chain head). */
  head: string | null;
  brokenAt?: {
    id: string;
    reason: "content_changed" | "link_broken" | "unsealed_in_chain" | "signature_mismatch";
  };
}

/** Verify the chain. `audits` is newest-first, as stored. */
export function verifyChain(audits: AuditRecord[], key: string = getAuditKey()): ChainCheck {
  const oldestFirst = [...audits].reverse();
  let prev = GENESIS;
  let length = 0;
  let legacy = 0;
  let unkeyed = 0;
  let started = false;
  for (const a of oldestFirst) {
    if (!a.recordHash) {
      if (started) return { ok: false, length, legacy, unkeyed, head: prev, brokenAt: { id: a.id, reason: "unsealed_in_chain" } };
      legacy += 1;
      continue;
    }
    started = true;
    if (a.prevHash !== prev) return { ok: false, length, legacy, unkeyed, head: prev, brokenAt: { id: a.id, reason: "link_broken" } };
    if (recordDigest(a) !== a.recordHash) return { ok: false, length, legacy, unkeyed, head: prev, brokenAt: { id: a.id, reason: "content_changed" } };
    if (a.recordMac) {
      const expected = recordMac(a, key);
      const bufExpected = Buffer.from(expected, "hex");
      const bufActual = Buffer.from(a.recordMac, "hex");
      const matches = bufExpected.length === bufActual.length && timingSafeEqual(bufExpected, bufActual);
      if (!matches) {
        return { ok: false, length, legacy, unkeyed, head: prev, brokenAt: { id: a.id, reason: "signature_mismatch" } };
      }
    } else {
      unkeyed += 1;
    }
    prev = a.recordHash;
    length += 1;
  }
  return { ok: true, length, legacy, unkeyed, head: length ? prev : null };
}
