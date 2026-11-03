import { guardApi } from "@/lib/api/http";
import { readState } from "@/lib/runtime/store";
import { auditToMarkdown, emailToHtml } from "@/lib/review/audit";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Download an approved email or its audit record: ?format=json | md | html | print */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = guardApi(req, { auth: true });
  if (!guard.ok) return guard.response;
  const { id } = await ctx.params;
  const audit = readState().audits.find((a) => a.id === id);
  if (!audit) return new Response("Audit record not found", { status: 404 });
  const format = new URL(req.url).searchParams.get("format") ?? "json";
  const attach = (name: string) => ({ "Content-Disposition": `attachment; filename="${name}"` });
  switch (format) {
    case "md":
      return new Response(auditToMarkdown(audit), { headers: { "Content-Type": "text/markdown; charset=utf-8", ...attach(`${id}-audit.md`) } });
    case "html":
      return new Response(emailToHtml(audit), { headers: { "Content-Type": "text/html; charset=utf-8", ...attach(`${id}-email.html`) } });
    case "print":
      return new Response(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Audit ${esc(id)}</title><style>body{font:14px/1.5 system-ui,sans-serif;max-width:860px;margin:32px auto;padding:0 24px;color:#111}pre{white-space:pre-wrap;font:13px/1.5 ui-monospace,monospace;background:#f6f6f6;padding:16px;border-radius:8px}@media print{button{display:none}}</style></head><body><button onclick="print()">Print</button><pre>${esc(auditToMarkdown(audit))}</pre></body></html>`,
        { headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    default:
      return Response.json(audit, { headers: attach(`${id}-audit.json`) });
  }
}
