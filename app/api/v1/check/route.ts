import { apiCheck, draftTooLarge, CheckRequest, draftToCheck, unknownReferences } from "@/lib/api/v1";
import { apiError, apiOk, guardApi, MAX_BODY_BYTES, readApiState, readJson } from "@/lib/api/http";
import { effectiveRegistry } from "@/lib/runtime/store";
import { demoNow } from "@/lib/runtime/clock";

export const dynamic = "force-dynamic";

/** POST /api/v1/check — dry-run check of a draft (see lib/api/v1.ts). Never writes state, approves or sends. */
export async function POST(req: Request) {
  const guard = guardApi(req, { auth: true, rateLimit: true, maxBodyBytes: MAX_BODY_BYTES });
  if (!guard.ok) return guard.response;
  const body = await readJson(req, CheckRequest, { maxBodyBytes: MAX_BODY_BYTES });
  if ("response" in body) return guard.wrap(body.response);
  const stored = readApiState();
  if ("response" in stored) return guard.wrap(stored.response);
  const { state } = stored;
  const registry = effectiveRegistry(state);
  const unknown = unknownReferences(body.data.campaign, registry);
  if (unknown) return guard.wrap(apiError(unknown, 400));
  // HTML can be up to 64 KB; the text it canonicalizes to is held to the plain-text body limit before anything is checked.
  const tooLarge = draftTooLarge(draftToCheck(body.data));
  if (tooLarge) return guard.wrap(apiError(tooLarge, 413));
  return guard.wrap(apiOk(apiCheck(body.data, registry, new Date(demoNow(state)))));
}
