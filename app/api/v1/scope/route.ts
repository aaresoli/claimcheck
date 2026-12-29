import { apiScope, ScopeRequest, unknownReferences } from "@/lib/api/v1";
import { apiError, apiOk, guardApi, MAX_BODY_BYTES, readApiState, readJson } from "@/lib/api/http";
import { effectiveRegistry } from "@/lib/runtime/store";

export const dynamic = "force-dynamic";

/** POST /api/v1/scope — the sources that apply to a campaign, and why this brand's others don't. */
export async function POST(req: Request) {
  const guard = guardApi(req, { auth: true, rateLimit: true, maxBodyBytes: MAX_BODY_BYTES });
  if (!guard.ok) return guard.response;
  const body = await readJson(req, ScopeRequest, { maxBodyBytes: MAX_BODY_BYTES });
  if ("response" in body) return guard.wrap(body.response);
  const stored = readApiState();
  if ("response" in stored) return guard.wrap(stored.response);
  const registry = effectiveRegistry(stored.state);
  const unknown = unknownReferences(body.data.campaign, registry);
  if (unknown) return guard.wrap(apiError(unknown, 400));
  return guard.wrap(apiOk(apiScope(body.data.campaign, registry)));
}
