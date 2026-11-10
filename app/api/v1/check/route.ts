import { apiCheck, CheckRequest, unknownReferences } from "@/lib/api/v1";
import { apiError, apiOk, guardApi, MAX_BODY_BYTES, readJson } from "@/lib/api/http";
import { effectiveRegistry, readState } from "@/lib/runtime/store";
import { demoNow } from "@/lib/runtime/clock";

export const dynamic = "force-dynamic";

/** POST /api/v1/check — dry-run check of a draft (see lib/api/v1.ts). Never writes state, approves or sends. */
export async function POST(req: Request) {
  const guard = guardApi(req, { auth: true, rateLimit: true, maxBodyBytes: MAX_BODY_BYTES });
  if (!guard.ok) return guard.response;
  const body = await readJson(req, CheckRequest, { maxBodyBytes: MAX_BODY_BYTES });
  if ("response" in body) return guard.wrap(body.response);
  const state = readState();
  const registry = effectiveRegistry(state);
  const unknown = unknownReferences(body.data.campaign, registry);
  if (unknown) return guard.wrap(apiError(unknown, 400));
  return guard.wrap(apiOk(apiCheck(body.data, registry, new Date(demoNow(state)))));
}
