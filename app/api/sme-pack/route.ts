import { smePackCsv, smePackMarkdown } from "@/lib/sme/pack";

export const dynamic = "force-dynamic";

/** SME briefing pack download: ?format=md (default) | csv */
export async function GET(req: Request) {
  const format = new URL(req.url).searchParams.get("format") ?? "md";
  const today = new Date().toISOString().slice(0, 10);
  if (format === "csv") {
    return new Response(smePackCsv(), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="claimcheck-sme-inventory-${today}.csv"` },
    });
  }
  return new Response(smePackMarkdown(today), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="claimcheck-sme-briefing-pack-${today}.md"` },
  });
}
