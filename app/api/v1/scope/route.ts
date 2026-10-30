import { apiScope, ScopeRequest, unknownReferences } from "@/lib/api/v1";
import { apiError, apiOk, readJson } from "@/lib/api/http";
import { effectiveRegistry, readState } from "@/lib/runtime/store";

export const dynamic = "force-dynamic";

/** POST /api/v1/scope — the sources that apply to a campaign, and why this brand's others don't. */
export async function POST(req: Request) {
  const body = await readJson(req, ScopeRequest);
  if ("response" in body) return body.response;
  const registry = effectiveRegistry(readState());
  const unknown = unknownReferences(body.data.campaign, registry);
  if (unknown) return apiError(unknown, 400);
  return apiOk(apiScope(body.data.campaign, registry));
}
