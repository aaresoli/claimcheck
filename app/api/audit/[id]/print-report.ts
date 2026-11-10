import type { AuditRecord } from "@/lib/runtime/types";
import { auditValidUntil } from "@/lib/runtime/types";
import { formatDate, formatWindow } from "@/lib/dates";
import { CLAIM_TYPE_LABEL, REASON_LABEL } from "@/lib/domain/labels";
import { sendWindowLine } from "@/lib/review/audit";
import { sampleClockNote } from "@/lib/runtime/clock";

/** Strict HTML escaping for injection prevention */
export function escHtml(str: unknown): string {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderPrintableAudit(r: AuditRecord): string {
  const c = r.campaign;
  const validUntil = auditValidUntil(r);
  const reviewerLabel = r.approvedBy ? `${r.approvedBy.label} (${r.reviewer})` : r.reviewer;
  const hasOverride = Boolean(r.overrideJustification);
  const clockNote = sampleClockNote();

  const paragraphs = r.draft.body
    .split(/\n{2,}/)
    .map((p) => `<p style="margin: 0 0 12px 0; line-height: 1.6;">${escHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>ClaimCheck Audit Report — ${escHtml(r.id)}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #111827;
      background: #f9fafb;
      margin: 0;
      padding: 24px;
      line-height: 1.5;
      font-size: 14px;
    }
    .container {
      max-width: 960px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e5e7eb;
      border-radius: 12px;
      padding: 36px 40px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
    }
    .no-print-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: #1e293b;
      color: #ffffff;
      padding: 12px 20px;
      border-radius: 8px;
      margin-bottom: 24px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 16px;
      font-size: 13px;
      font-weight: 600;
      border-radius: 6px;
      cursor: pointer;
      border: none;
      text-decoration: none;
    }
    .btn-primary { background: #2563eb; color: #ffffff; }
    .btn-primary:hover { background: #1d4ed8; }
    .btn-secondary { background: #334155; color: #e2e8f0; }
    .btn-secondary:hover { background: #475569; }

    header {
      border-bottom: 2px solid #e5e7eb;
      padding-bottom: 20px;
      margin-bottom: 28px;
    }
    .header-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }
    .brand-eyebrow {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #2563eb;
      margin: 0 0 4px 0;
    }
    h1 {
      font-size: 24px;
      font-weight: 700;
      margin: 0 0 6px 0;
      color: #0f172a;
    }
    .audit-id {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 13px;
      color: #64748b;
    }
    .statement-banner {
      background: #eff6ff;
      border-left: 4px solid #2563eb;
      padding: 12px 16px;
      margin-top: 16px;
      font-size: 13px;
      color: #1e40af;
      border-radius: 0 6px 6px 0;
    }

    section {
      margin-bottom: 32px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    h2 {
      font-size: 16px;
      font-weight: 700;
      color: #0f172a;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 8px;
      margin: 0 0 16px 0;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    h3 {
      font-size: 14px;
      font-weight: 600;
      margin: 16px 0 8px 0;
      color: #1e293b;
    }

    .meta-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 12px 20px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 16px 20px;
      margin-bottom: 20px;
    }
    .meta-item { display: flex; flex-direction: column; }
    .meta-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 600; }
    .meta-val { font-size: 13px; font-weight: 500; color: #0f172a; margin-top: 2px; }

    .verdict-pills {
      display: flex;
      gap: 12px;
      margin-bottom: 16px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 14px;
      border-radius: 20px;
      font-size: 13px;
      font-weight: 600;
    }
    .pill-pass { background: #dcfce7; color: #15803d; border: 1px solid #86efac; }
    .pill-clarify { background: #fef3c7; color: #b45309; border: 1px solid #fde68a; }
    .pill-escalate { background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; }

    .override-box {
      background: #fffbeb;
      border: 1px solid #f59e0b;
      border-radius: 8px;
      padding: 14px 18px;
      margin-bottom: 20px;
    }
    .override-box.no-override {
      background: #f8fafc;
      border-color: #cbd5e1;
    }

    .email-preview {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 20px 24px;
      font-size: 14px;
    }
    .email-meta {
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .email-meta p { margin: 4px 0; font-size: 13px; }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      margin: 12px 0;
    }
    th, td {
      border: 1px solid #e2e8f0;
      padding: 8px 12px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f1f5f9;
      font-weight: 600;
      color: #334155;
    }
    tr:nth-child(even) td { background: #f8fafc; }

    .badge {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .badge-pass { background: #dcfce7; color: #166534; }
    .badge-clarify { background: #fef3c7; color: #92400e; }
    .badge-escalate { background: #fee2e2; color: #991b1b; }

    .claim-card {
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 14px 18px;
      margin-bottom: 14px;
      background: #ffffff;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .claim-header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      margin-bottom: 8px;
    }

    .integrity-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 16px 20px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      line-height: 1.7;
    }

    @media print {
      body { background: #ffffff; padding: 0; color: #000000; font-size: 12px; }
      .container { max-width: 100%; border: none; padding: 0; box-shadow: none; }
      .no-print, .no-print-bar { display: none !important; }
      a { text-decoration: none; color: inherit; }
      table { page-break-inside: auto; }
      tr { page-break-inside: avoid; page-break-after: auto; }
      .claim-card, section { page-break-inside: avoid; break-inside: avoid; }
      @page { margin: 1.5cm; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="no-print-bar">
      <div>
        <strong>Printable Audit Report</strong> · Ready for print or PDF export
      </div>
      <div style="display: flex; gap: 8px;">
        <button class="btn btn-primary" onclick="window.print()">Print Report</button>
        <a class="btn btn-secondary" href="/api/audit/${escHtml(encodeURIComponent(r.id))}?format=md">Download MD</a>
        <a class="btn btn-secondary" href="/api/audit/${escHtml(encodeURIComponent(r.id))}?format=json">Download JSON</a>
        <a class="btn btn-secondary" href="/api/audit/${escHtml(encodeURIComponent(r.id))}?format=html">Email HTML</a>
      </div>
    </div>

    <header>
      <div class="header-top">
        <div>
          <p class="brand-eyebrow">ClaimCheck · Temporal Authority Audit</p>
          <h1>Promotional Email Approval Record</h1>
          <p class="audit-id">Audit ID: <strong>${escHtml(r.id)}</strong> · Approved on ${escHtml(formatDate(r.approvedAt.slice(0, 10)))}</p>${clockNote ? `
          <p class="audit-id">${escHtml(clockNote)}</p>` : ""}
        </div>
        <div style="text-align: right;">
          <span class="pill ${r.summary.escalate > 0 ? "pill-escalate" : r.summary.clarify > 0 ? "pill-clarify" : "pill-pass"}">
            ${hasOverride ? "Approved with Override" : r.summary.escalate > 0 || r.summary.clarify > 0 ? "Approval with Flagged Claims" : "All Checks Passed"}
          </span>
        </div>
      </div>
      <div class="statement-banner">
        <strong>Authority Boundary:</strong> ${escHtml(r.statement)}
      </div>
    </header>

    <section aria-labelledby="sec-summary">
      <h2 id="sec-summary">1. Executive Decision Summary</h2>
      <div class="verdict-pills">
        <span class="pill pill-pass"><strong>${r.summary.pass}</strong> PASS</span>
        <span class="pill pill-clarify"><strong>${r.summary.clarify}</strong> CLARIFY</span>
        <span class="pill pill-escalate"><strong>${r.summary.escalate}</strong> ESCALATE</span>
        <span style="margin-left: auto; align-self: center; color: #64748b; font-size: 13px;">
          Total Claims Checked: <strong>${r.claims.length}</strong>
        </span>
      </div>

      <div class="meta-grid">
        <div class="meta-item">
          <span class="meta-label">Brand & Hotel</span>
          <span class="meta-val">${escHtml(r.brandName)} — ${escHtml(r.propertyName)}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Region</span>
          <span class="meta-val">${escHtml(c.region)}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Send Date</span>
          <span class="meta-val">${escHtml(formatDate(c.sendDate))}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Valid Until</span>
          <span class="meta-val">${escHtml(validUntil ? formatDate(validUntil) : "Not date-bound")}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Booking Window</span>
          <span class="meta-val">${escHtml(formatWindow(c.bookingWindow))}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Stay Window</span>
          <span class="meta-val">${escHtml(formatWindow(c.stayWindow))}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Audience & Intent</span>
          <span class="meta-val">${escHtml(c.audience || "—")} / ${escHtml(c.offerIntent || "—")}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Approved By</span>
          <span class="meta-val">${escHtml(reviewerLabel)}</span>
        </div>
        ${r.overrideCosignedBy ? `
        <div class="meta-item">
          <span class="meta-label">Co-signed By</span>
          <span class="meta-val">${escHtml(r.overrideCosignedBy.label)}</span>
        </div>` : ""}
        ${r.submissionId ? `<div class="meta-item"><span class="meta-label">Franchise Submission</span><span class="meta-val">${escHtml(r.submissionId)}</span></div>` : ""}
        <div class="meta-item">
          <span class="meta-label">Verification Mode & Time</span>
          <span class="meta-val">${escHtml(r.mode === "mock" ? "Sample-data mode" : "LLM mode")} · ${r.reviewDurationMs != null ? `${Math.round(r.reviewDurationMs / 1000)}s` : "—"}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">Authority Data Version</span>
          <span class="meta-val">${escHtml(r.dataVersion)}</span>
        </div>
      </div>

      <div class="override-box ${hasOverride ? "" : "no-override"}">
        <p style="margin: 0 0 4px 0; font-weight: 700; font-size: 13px; color: ${hasOverride ? "#92400e" : "#475569"};">
          ${hasOverride ? "⚠ Reviewer Override Recorded" : "No Override Recorded"}
        </p>
        <p style="margin: 0; font-size: 13px; color: ${hasOverride ? "#78350f" : "#64748b"};">
          ${hasOverride ? `Justification: “${escHtml(r.overrideJustification)}” — recorded by ${escHtml(reviewerLabel)}` : "The reviewer did not record an override for this decision."}
        </p>
        ${r.overrideCosignedBy ? `
        <p style="margin: 6px 0 0 0; font-size: 13px; color: #78350f;">
          Co-signed by: <strong>${escHtml(r.overrideCosignedBy.label)}</strong>${r.overrideCosignNote ? ` — “${escHtml(r.overrideCosignNote)}”` : ""}
        </p>` : ""}
      </div>
    </section>

    <section aria-labelledby="sec-email">
      <h2 id="sec-email">2. Approved Email Content</h2>
      <div class="email-preview">
        <div class="email-meta">
          <p><strong>Subject:</strong> ${escHtml(r.draft.subject)}</p>
          <p><strong>Preheader:</strong> ${escHtml(r.draft.preheader)}</p>
        </div>
        <div>
          ${paragraphs}
        </div>
      </div>
    </section>

    <section aria-labelledby="sec-claims">
      <h2 id="sec-claims">3. Claims Verification Register</h2>
      <table>
        <thead>
          <tr>
            <th style="width: 30px;">#</th>
            <th>Claim Text</th>
            <th>Type</th>
            <th>Verdict</th>
            <th>Reason</th>
            <th>Authoritative Source(s)</th>
            <th>Routed Owner</th>
          </tr>
        </thead>
        <tbody>
          ${r.claims.map((x, i) => {
            const verdictCls = x.result === "PASS" ? "badge-pass" : x.result === "CLARIFY" ? "badge-clarify" : "badge-escalate";
            const sourcesList = x.sources.length
              ? x.sources.map((s) => `${escHtml(s.title)} (${escHtml(s.id)} v${escHtml(s.version)})`).join("<br>")
              : '<span style="color: #94a3b8;">No matching source</span>';
            return `
              <tr>
                <td style="font-family: ui-monospace, monospace; text-align: center;">${i + 1}</td>
                <td><strong>“${escHtml(x.text)}”</strong></td>
                <td>${escHtml(CLAIM_TYPE_LABEL[x.claimType] ?? x.claimType)}</td>
                <td><span class="badge ${verdictCls}">${escHtml(x.result)}</span></td>
                <td>${escHtml(REASON_LABEL[x.reasonCode] ?? x.reasonCode)}</td>
                <td>${sourcesList}</td>
                <td>${escHtml(x.owner.role)}</td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    </section>

    ${r.emailChecks?.length ? `
    <section aria-labelledby="sec-email-checks">
      <h2 id="sec-email-checks">4. Email-Level Compliance Checks</h2>
      <table>
        <thead>
          <tr>
            <th>Status</th>
            <th>Check</th>
            <th>Basis</th>
            <th>Citing Source(s)</th>
            <th>Detail</th>
          </tr>
        </thead>
        <tbody>
          ${r.emailChecks.map((k) => `
            <tr>
              <td>
                <span class="badge ${k.status === "pass" ? "badge-pass" : "badge-escalate"}">
                  ${k.status === "pass" ? "✓ PASS" : "✕ FAIL"}
                </span>
              </td>
              <td><strong>${escHtml(k.label)}</strong></td>
              <td>${escHtml(k.basis === "legal" ? "Legal Rule" : "Brand Standard")}</td>
              <td>${escHtml(k.sourceIds.join(", ") || "—")}</td>
              <td>${escHtml(k.detail)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </section>
    ` : ""}

    <section aria-labelledby="sec-details">
      <h2 id="sec-details">5. Detailed Evidence & Checks</h2>
      ${r.claims.map((x, i) => {
        const verdictCls = x.result === "PASS" ? "badge-pass" : x.result === "CLARIFY" ? "badge-clarify" : "badge-escalate";
        return `
          <div class="claim-card">
            <div class="claim-header">
              <span style="font-weight: 700; font-size: 14px;">
                ${i + 1}. “${escHtml(x.text)}”
              </span>
              <span class="badge ${verdictCls}">${escHtml(x.result)}</span>
            </div>
            <p style="margin: 0 0 10px 0; font-size: 13px; color: #475569;">
              ${escHtml(x.explanation)}
            </p>
            ${x.sources.length ? `
              <div style="font-size: 12px; margin-bottom: 8px;">
                <strong>Sources:</strong>
                <ul style="margin: 4px 0 0 0; padding-left: 20px;">
                  ${x.sources.map((s) => `
                    <li>
                      <strong>${escHtml(s.title)}</strong> (${escHtml(s.id)} v${escHtml(s.version)}, ${escHtml(s.status)}) — ${escHtml(s.provenance)}
                      <br><span style="color: #475569;">Source windows at approval: ${escHtml([
                        s.publishWindow && `publication ${formatWindow(s.publishWindow)}`,
                        s.bookingWindow && `booking ${formatWindow(s.bookingWindow)}`,
                        s.stayWindow && `stay ${formatWindow(s.stayWindow)}`,
                      ].filter(Boolean).join(" · ") || "none recorded")}</span>
                    </li>
                  `).join("")}
                </ul>
              </div>
            ` : ""}
            ${x.checks.length ? `
              <div style="font-size: 12px; margin-bottom: 8px;">
                <strong>Checks:</strong>
                <ul style="margin: 4px 0 0 0; padding-left: 20px;">
                  ${x.checks.map((k) => `
                    <li>
                      ${k.status === "pass" ? "✓" : k.status === "fail" ? "✕" : "–"} <strong>${escHtml(k.label)}</strong>: ${escHtml(k.detail)}
                    </li>
                  `).join("")}
                </ul>
              </div>
            ` : ""}
            ${x.nextStep ? `
              <p style="margin: 8px 0 0 0; font-size: 12px; color: #b45309; background: #fffbeb; padding: 6px 10px; border-radius: 4px;">
                <strong>Next Step:</strong> ${escHtml(x.nextStep)}
              </p>
            ` : ""}
          </div>
        `;
      }).join("")}
    </section>

    <section aria-labelledby="sec-integrity">
      <h2 id="sec-integrity">6. Integrity & Tamper Evidence</h2>
      <div class="integrity-box">
        <div><strong>Approved Text SHA-256:</strong> ${escHtml(r.textHash ?? "Not recorded")}</div>
        ${r.checkedAt ? `<div><strong>Checked Timestamp:</strong> ${escHtml(r.checkedAt)}</div>` : ""}
        ${r.sendWindow ? `<div><strong>Send Window:</strong> ${escHtml(sendWindowLine(r.sendWindow))}</div>` : ""}
        <div><strong>Valid Until:</strong> ${escHtml(validUntil ? formatDate(validUntil) : "Not date-bound")}</div>
        ${r.recordHash ? `<div><strong>Record Hash (SHA-256):</strong> ${escHtml(r.recordHash)}</div>` : ""}
        ${r.prevHash ? `<div><strong>Previous Record Hash:</strong> ${escHtml(r.prevHash)}</div>` : ""}
        <div style="margin-top: 8px; color: #64748b; font-family: -apple-system, BlinkMacSystemFont, sans-serif;">
          This report shows the approval snapshot. The approved-text hash binds the decision to the exact email content; source changes may affect sendability and require a pre-send recheck.
        </div>
      </div>
    </section>
  </div>
</body>
</html>`;
}
