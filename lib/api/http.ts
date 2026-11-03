import { createHash, timingSafeEqual } from "node:crypto";
import type { ZodType } from "zod";
import { invalidRequest, type ApiError } from "./v1";

/** Shared request handling for the v1 routes: size limit, auth guard, rate limit, JSON parsing and schema validation. */

export const MAX_BODY_BYTES = 64 * 1024; // 64 KB: the largest committed email is under 1 KB
const NO_STORE = { "Cache-Control": "no-store" };

export const apiError = (body: ApiError, status: number, headers: HeadersInit = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...headers } });

export const apiOk = (body: unknown, headers: HeadersInit = {}) =>
  Response.json(body, { headers: { ...NO_STORE, ...headers } });

/** Client key fingerprint for rate limiting: API key hash if present, else x-forwarded-for first hop, else 'local'. */
export function getClientKey(req: Request): string {
  const authHeader = req.headers.get("authorization");
  const bearerKey = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const xApiKey = req.headers.get("x-api-key")?.trim();
  const rawKey = bearerKey || xApiKey;

  if (rawKey) {
    const fingerprint = createHash("sha256").update(rawKey).digest("hex").slice(0, 16);
    return `key:${fingerprint}`;
  }

  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const firstHop = xff.split(",")[0].trim();
    if (firstHop) {
      return `ip:${firstHop}`;
    }
  }

  return "local";
}

interface RateBucket {
  count: number;
  windowStart: number;
}

const rateBuckets = new Map<string, RateBucket>();
let rateLimitClock: (() => number) | null = null;

/** Reset rate limit buckets or inject a custom clock for testing. */
export function resetRateLimiter(clock?: () => number) {
  rateBuckets.clear();
  rateLimitClock = clock ?? null;
}

export interface RateLimitResult {
  limited: boolean;
  limit: number;
  remaining: number;
  resetSec: number;
  retryAfterSec: number;
  headers: Record<string, string>;
}

export function checkRateLimit(req: Request): RateLimitResult | null {
  const envLimitStr = process.env.CLAIMCHECK_RATE_LIMIT_PER_MIN;
  let baseLimit = 120;
  if (envLimitStr !== undefined && envLimitStr.trim() !== "") {
    const parsed = Number.parseInt(envLimitStr, 10);
    if (!Number.isNaN(parsed)) {
      if (parsed === 0) return null; // 0 disables rate limiting
      baseLimit = parsed;
    }
  }

  const isSameOrigin = req.headers.get("sec-fetch-site") === "same-origin";
  // Same-origin UI requests (e.g. pre-flight panel during typing) count against a separate, 4x higher bucket
  // (default 480 req/min) so normal typing never trips it.
  const limit = isSameOrigin ? baseLimit * 4 : baseLimit;
  const baseClientKey = getClientKey(req);
  const bucketKey = isSameOrigin ? `same-origin:${baseClientKey}` : `external:${baseClientKey}`;

  const nowMs = rateLimitClock ? rateLimitClock() : Date.now();
  const windowMs = 60_000;
  const windowStart = Math.floor(nowMs / windowMs) * windowMs;
  const windowEnd = windowStart + windowMs;
  const resetSec = Math.floor(windowEnd / 1000);
  const retryAfterSec = Math.max(1, Math.ceil((windowEnd - nowMs) / 1000));

  let bucket = rateBuckets.get(bucketKey);
  if (!bucket || bucket.windowStart !== windowStart) {
    bucket = { count: 0, windowStart };
    rateBuckets.set(bucketKey, bucket);
  }

  bucket.count += 1;
  const limited = bucket.count > limit;
  const remaining = Math.max(0, limit - bucket.count);

  const headers: Record<string, string> = {
    "X-RateLimit-Limit": limit.toString(),
    "X-RateLimit-Remaining": remaining.toString(),
    "X-RateLimit-Reset": resetSec.toString(),
  };
  if (limited) {
    headers["Retry-After"] = retryAfterSec.toString();
  }

  return {
    limited,
    limit,
    remaining,
    resetSec,
    retryAfterSec,
    headers,
  };
}

export interface GuardOptions {
  auth?: boolean;
  rateLimit?: boolean;
  maxBodyBytes?: number;
}

export type GuardResult =
  | { ok: true; headers: Record<string, string>; wrap: (res: Response) => Response }
  | { ok: false; response: Response };

/**
 * Reusable HTTP guard for ClaimCheck routes:
 * - Request size cap (checks Content-Length header against maxBodyBytes)
 * - Optional API key authentication (constant-time SHA-256 + timingSafeEqual; same-origin demo exemption)
 * - Rate limiting (fixed-window in-memory per client)
 */
export function guardApi(req: Request, options: GuardOptions = {}): GuardResult {
  // 1. Content-Length header check
  if (options.maxBodyBytes !== undefined) {
    const contentLength = req.headers.get("content-length");
    if (contentLength) {
      const parsedLen = Number.parseInt(contentLength, 10);
      if (!Number.isNaN(parsedLen) && parsedLen > options.maxBodyBytes) {
        return {
          ok: false,
          response: apiError(
            {
              error: "too_large",
              message: `Request bodies are limited to ${options.maxBodyBytes / 1024} KB.`,
            },
            413,
          ),
        };
      }
    }
  }

  // 2. Authentication check
  if (options.auth) {
    const apiKeyEnv = process.env.CLAIMCHECK_API_KEY;
    if (apiKeyEnv && apiKeyEnv.trim() !== "") {
      const secFetchSite = req.headers.get("sec-fetch-site");
      // Exemption: requests with header Sec-Fetch-Site: same-origin (browsers set it; page scripts can't forge it cross-origin) pass.
      // Demo convenience pending SSO, not true authentication — a non-browser client can send that header.
      if (secFetchSite !== "same-origin") {
        const authHeader = req.headers.get("authorization");
        const bearerKey = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
        const xApiKey = req.headers.get("x-api-key")?.trim();
        const providedKey = bearerKey || xApiKey;

        if (!providedKey) {
          return {
            ok: false,
            response: apiError(
              {
                error: "unauthorized",
                message: "A valid API key is required via Authorization: Bearer <key> or X-API-Key: <key>.",
              },
              401,
              { "WWW-Authenticate": "Bearer" },
            ),
          };
        }

        // Compare in constant time: hash both with SHA-256, then crypto.timingSafeEqual
        const hProvided = createHash("sha256").update(providedKey).digest();
        const hExpected = createHash("sha256").update(apiKeyEnv.trim()).digest();
        if (!timingSafeEqual(hProvided, hExpected)) {
          return {
            ok: false,
            response: apiError(
              {
                error: "unauthorized",
                message: "Invalid API key.",
              },
              401,
              { "WWW-Authenticate": "Bearer" },
            ),
          };
        }
      }
    }
  }

  // 3. Rate limiting check
  let responseHeaders: Record<string, string> = {};
  if (options.rateLimit) {
    const rl = checkRateLimit(req);
    if (rl) {
      responseHeaders = { ...rl.headers };
      if (rl.limited) {
        return {
          ok: false,
          response: apiError(
            {
              error: "rate_limited",
              message: `Rate limit of ${rl.limit} requests/minute exceeded. Retry in ${rl.retryAfterSec} seconds.`,
            },
            429,
            rl.headers,
          ),
        };
      }
    }
  }

  return {
    ok: true,
    headers: responseHeaders,
    wrap: (res: Response) => {
      for (const [k, v] of Object.entries(responseHeaders)) {
        res.headers.set(k, v);
      }
      return res;
    },
  };
}

/**
 * Read at most `maxBytes` of the body, stopping as soon as the limit is passed, so an oversized or lying
 * Content-Length can't make the server buffer the whole request first. Returns null when the limit is exceeded.
 */
async function readBodyCapped(req: Request, maxBytes: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** Parse and validate a JSON body; returns the data or the error response to send. */
export async function readJson<T>(
  req: Request,
  schema: ZodType<T>,
  options?: { maxBodyBytes?: number },
): Promise<{ data: T } | { response: Response }> {
  const maxBytes = options?.maxBodyBytes ?? MAX_BODY_BYTES;
  const text = await readBodyCapped(req, maxBytes);
  if (text === null) {
    return { response: apiError({ error: "too_large", message: `Request bodies are limited to ${maxBytes / 1024} KB.` }, 413) };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { response: apiError({ error: "invalid_json", message: "The request body is not valid JSON." }, 400) };
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? { data: parsed.data } : { response: apiError(invalidRequest(parsed.error), 400) };
}
