import type { ZodType } from "zod";
import { invalidRequest, type ApiError } from "./v1";

/** Shared request handling for the v1 routes: size limit, JSON parsing and schema validation. */

export const MAX_BODY_BYTES = 64 * 1024;
const NO_STORE = { "Cache-Control": "no-store" };

export const apiError = (body: ApiError, status: number) => Response.json(body, { status, headers: NO_STORE });
export const apiOk = (body: unknown) => Response.json(body, { headers: NO_STORE });

/** Parse and validate a JSON body; returns the data or the error response to send. */
export async function readJson<T>(req: Request, schema: ZodType<T>): Promise<{ data: T } | { response: Response }> {
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return { response: apiError({ error: "too_large", message: `Request bodies are limited to ${MAX_BODY_BYTES / 1024} KB.` }, 413) };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { response: apiError({ error: "invalid_json", message: "The request body is not valid JSON." }, 400) };
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? { data: parsed.data } : { response: apiError(invalidRequest(parsed.error), 400) };
}
