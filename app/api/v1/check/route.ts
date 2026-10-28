import { apiCheck, CheckRequest, unknownReferences } from "@/lib/api/v1";
import { apiError, apiOk, readJson } from "@/lib/api/http";
import { effectiveRegistry, readState } from "@/lib/runtime/store";

export const dynamic = "force-dynamic";

/** POST /api/v1/check — dry-run check of a draft (see lib/api/v1.ts). Never writes state, approves or sends. */
export async function POST(req: Request) {
  const body = await readJson(req, CheckRequest);
  if ("response" in body) return body.response;
  const registry = effectiveRegistry(readState());
  const unknown = unknownReferences(body.data.campaign, registry);
  if (unknown) return apiError(unknown, 400);
  return apiOk(apiCheck(body.data, registry));
}
