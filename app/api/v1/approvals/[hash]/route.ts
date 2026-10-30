import { approvalStatus } from "@/lib/api/v1";
import { apiError, apiOk } from "@/lib/api/http";
import { effectiveRegistry, readState } from "@/lib/runtime/store";

export const dynamic = "force-dynamic";

/** GET /api/v1/approvals/{textSha256}?sendDate=YYYY-MM-DD — the pre-send check (see approvalStatus in lib/api/v1.ts). */
export async function GET(req: Request, { params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  const sendDate = new URL(req.url).searchParams.get("sendDate") ?? undefined;
  if (!/^[0-9a-f]{64}$/.test(hash)) return apiError({ error: "invalid_request", message: "textSha256 must be 64 lower-case hex characters." }, 400);
  if (sendDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(sendDate)) return apiError({ error: "invalid_request", message: "sendDate must be YYYY-MM-DD." }, 400);
  const state = readState();
  const status = approvalStatus(hash, state.audits, effectiveRegistry(state), sendDate, new Date().toISOString().slice(0, 10));
  return status ? apiOk(status) : apiError({ error: "not_found", message: "No approval on record for this exact text. Check and approve it in ClaimCheck first." }, 404);
}
