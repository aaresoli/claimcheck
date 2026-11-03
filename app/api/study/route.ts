import { guardApi } from "@/lib/api/http";
import { allStudies, studyToCsv } from "@/lib/eval/study-store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const guard = guardApi(req, { auth: true });
  if (!guard.ok) return guard.response;
  const format = new URL(req.url).searchParams.get("format") ?? "json";
  if (format !== "json" && format !== "csv") return new Response("Use format=json or format=csv", { status: 400 });
  const sessions = allStudies();
  if (format === "csv") return new Response(studyToCsv(sessions), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="claimcheck-study.csv"' } });
  return Response.json({ sessions }, { headers: { "Content-Disposition": 'attachment; filename="claimcheck-study.json"' } });
}
