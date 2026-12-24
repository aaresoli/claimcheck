import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { z } from "zod";
import type { LlmResult } from "./client";

/** What this process answered from the cache and what it wrote to it, for the evaluation scripts' summary line. */
export const cacheStats = { hits: 0, writes: 0 };

/** Replay only (CLAIMCHECK_LLM_CACHE_ONLY=1): an answer that is not in the cache is a failure, and no server is called. */
export const cacheOnly = () => process.env.CLAIMCHECK_LLM_CACHE_ONLY?.trim() === "1";
export const NOT_CACHED = "not in the answer cache";

/**
 * Opt-in read-through cache for evaluation replays: with CLAIMCHECK_LLM_CACHE_DIR set, every successful response is kept
 * as a JSON file named by the SHA-256 of the whole request (`request`: provider, model, prompts, limits), and an identical
 * later call is answered from it (still validated by the schema). Failures are never cached. Unset (the default), nothing
 * is read or written. An unreadable or invalid cache file counts as a miss.
 *
 * The key holds the model's name, not its weights: two adapters served in turn under one name would share answers. Give
 * each its own CLAIMCHECK_LLM_CACHE_TAG (or its own folder); the tag joins the key only when set, so older caches hold.
 */
export function responseCache<S extends z.ZodType>(request: Record<string, unknown>, model: string, schema: S) {
  const dir = process.env.CLAIMCHECK_LLM_CACHE_DIR?.trim();
  if (!dir) return null;
  const tag = process.env.CLAIMCHECK_LLM_CACHE_TAG?.trim();
  const key = createHash("sha256")
    .update(JSON.stringify(tag ? { ...request, tag } : request))
    .digest("hex");
  const file = path.join(dir, `${key}.json`);
  return {
    read(): LlmResult<z.infer<S>> | null {
      try {
        const checked = schema.safeParse((JSON.parse(readFileSync(file, "utf8")) as { value: unknown }).value);
        if (!checked.success) return null;
        cacheStats.hits += 1;
        return { ok: true, value: checked.data };
      } catch {
        return null;
      }
    },
    write(value: unknown) {
      try {
        mkdirSync(dir, { recursive: true });
        writeFileSync(file, JSON.stringify({ provider: request.provider, model, value }));
        cacheStats.writes += 1;
      } catch {
        /* a cache that can't be written is only a cache miss next time */
      }
    },
  };
}
