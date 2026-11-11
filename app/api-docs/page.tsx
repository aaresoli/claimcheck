import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ApiConsole } from "@/components/api/console";
import { ButtonLink } from "@/components/ui/button";
import { scenarios } from "@/data/scenarios";
import { MAX_BODY_BYTES } from "@/lib/api/http";

export const metadata: Metadata = { title: "Integration API" };

const ENDPOINTS = [
  {
    method: "POST",
    path: "/api/v1/check",
    when: "While drafting, or as the email platform's pre-send hook",
    what: "Every claim with its verdict, reason, source and owner; the email-level checks; whether anything blocks approval; the send window; the audience sweep (who can receive this email); and textSha256, the hash approval is locked to.",
    errors: "400 invalid JSON, schema violation or unknown brand/hotel · 413 body over the limit",
  },
  {
    method: "GET",
    path: "/api/v1/approvals/{textSha256}?sendDate=YYYY-MM-DD&propertyId=…&segment=…",
    when: "Right before sending",
    what: "Whether a person approved this exact text for this hotel and audience segment (segment is all_guests, members or min_tier with minTier), and whether the approval still holds on sendDate: stored text intact, audit chain verified, no approved claim drifted against the current registry (including claims an LLM found), sendDate inside the send window, records fresh enough. All three parameters are required. Blockers are listed in plain language.",
    errors: "400 malformed hash, missing or impossible date, missing hotel or segment · 404 nobody approved this exact text",
  },
  {
    method: "POST",
    path: "/api/v1/approvals/lookup",
    when: "Right before sending, using the draft content (plain text or HTML)",
    what: "Pre-send check by draft content. Takes the draft (plain text or HTML) plus send intent (sendDate, propertyId, segment, minTier), canonicalizes HTML if provided, hashes the canonical text, and answers exactly like GET /api/v1/approvals/{textSha256}.",
    errors: "400 invalid request or schema violation · 404 nobody approved this exact text · 413 body over 64 KB",
  },
  {
    method: "POST",
    path: "/api/v1/scope",
    when: "Before drafting (step 2 of the review flow)",
    what: "The approved, in-scope, in-date sources a draft may use for this hotel, region and dates — and this brand's excluded sources with the reasons (draft, expired, out of scope, not opted in…).",
    errors: "400 invalid request",
  },
  {
    method: "GET",
    path: "/api/v1/openapi",
    when: "To generate a client",
    what: "The OpenAPI 3.1 document, generated from the same schemas that validate requests, so it can't drift from the implementation.",
    errors: "—",
  },
];

export default function ApiDocsPage() {
  const apiKeyConfigured = Boolean(process.env.CLAIMCHECK_API_KEY && process.env.CLAIMCHECK_API_KEY.trim());
  const scenarioExamples = ["w-black-friday-early", "cy-december-rates", "w-holiday-clean", "w-destination-fee", "eu-guarantee"]
    .map((id) => scenarios.find((s) => s.id === id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    .map((s) => ({ id: s.id, title: s.title, request: { campaign: s.campaign, draft: s.draft } }));
  const htmlExample = scenarios[0]
    ? [
        {
          id: "html-promo",
          title: "HTML email (with preheader & link)",
          request: {
            campaign: scenarios[0].campaign,
            draft: {
              subject: scenarios[0].draft.subject,
              html: `<html><body><span style="display:none">${scenarios[0].draft.preheader}</span><p>${scenarios[0].draft.body}</p></body></html>`,
            },
          },
        },
      ]
    : [];
  const examples = [...scenarioExamples, ...htmlExample];
  return (
    <>
      <PageHeader
        eyebrow="Integration API"
        title="ClaimCheck as a pre-send gate"
        description={
          <>
            Marketers draft in the tools they already use. A versioned JSON API lets those tools — an email platform&apos;s pre-send hook, the local-marketing approval
            workflow — ask ClaimCheck the two questions that matter: <em>what in this draft can&apos;t be backed?</em> and, right before sending, <em>is this exact text
            approved, and does the approval still hold?</em> The API is dry-run only: it never writes state, never approves and never sends. Approval stays a human act.
          </>
        }
        actions={
          <ButtonLink variant="secondary" href="/api/v1/openapi" target="_blank">
            OpenAPI 3.1 document ↗
          </ButtonLink>
        }
      />

      {!apiKeyConfigured && (
        <aside aria-label="Demo notice" className="mb-6 rounded-xl border border-line bg-paper px-4 py-3 text-sm text-ink-soft">
          <p className="font-semibold text-ink">No API key configured — the integration API is open on this local demo.</p>
        </aside>
      )}

      <section aria-labelledby="flow-h" className="mb-8">
        <h2 id="flow-h" className="mb-3 text-lg font-semibold text-ink">
          The integration pattern
        </h2>
        <ol className="grid gap-3 md:grid-cols-4">
          {[
            ["Draft", "The platform calls POST /api/v1/check as the marketer writes, and shows the claims that can't be backed — before a reviewer ever sees them."],
            ["Review", "A person checks the email in ClaimCheck, resolves or escalates, and approves. Approval is locked to the text's SHA-256 and sealed into the audit chain."],
            ["Wait", "Until the send date, ClaimCheck re-checks the approved email against the registry and flags drift (a rate revised, an offer withdrawn)."],
            ["Send", "The platform calls GET /api/v1/approvals/{textSha256} with the send date, hotel and audience segment, and sends only if sendable is true. The platform sends; ClaimCheck never does."],
          ].map(([t, b], i) => (
            <li key={t} className="border-t border-line pt-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-accent text-xs font-semibold text-accent tabular-nums">{i + 1}</span>
                {t}
              </p>
              <p className="mt-2 text-sm leading-6 text-ink-soft">{b}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="ref-h" className="mb-8">
        <h2 id="ref-h" className="mb-3 text-lg font-semibold text-ink">
          Endpoints
        </h2>
        <div className="border-t border-line">
          <div className="hidden gap-4 border-b border-line bg-canvas px-3 py-2 font-label text-xs text-muted md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.7fr)_minmax(0,0.9fr)]">
            <span>Endpoint</span><span>When</span><span>Returns</span><span>Errors</span>
          </div>
          {ENDPOINTS.map((e) => (
            <article key={e.path} className="grid min-w-0 gap-4 border-b border-line py-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.7fr)_minmax(0,0.9fr)] md:px-3">
              <div className="min-w-0"><p className="font-label text-xs text-muted md:hidden">Endpoint</p><p className="mt-1 flex min-w-0 flex-wrap items-start gap-2 md:mt-0"><span className="rounded-sm bg-ink px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">{e.method}</span><code className="min-w-0 break-all rounded-lg bg-canvas px-2 py-1 font-mono text-xs text-ink">{e.path}</code></p></div>
              <div><p className="font-label text-xs text-muted md:hidden">When</p><p className="mt-1 text-sm leading-6 text-ink-soft md:mt-0">{e.when}</p></div>
              <div><p className="font-label text-xs text-muted md:hidden">Returns</p><p className="mt-1 text-sm leading-6 text-ink-soft md:mt-0">{e.what}</p></div>
              <div><p className="font-label text-xs text-muted md:hidden">Errors</p><p className="mt-1 text-xs leading-5 text-muted md:mt-0">{e.errors}</p></div>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="try-h" className="mb-8">
        <h2 id="try-h" className="mb-1 text-lg font-semibold text-ink">
          Try it
        </h2>
        <p className="mb-3 text-sm text-muted">Live calls against this server, using the same registry (and demo overrides) as the review workspace.</p>
        <ApiConsole examples={examples} />
      </section>

      <section aria-labelledby="curl-h" className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <h2 id="curl-h" className="mb-2 text-sm font-semibold text-ink">
            From a terminal
          </h2>
          <pre tabIndex={0} aria-label="Example terminal commands" className="overflow-x-auto rounded-lg bg-canvas p-4 font-mono text-[12px] leading-5 text-ink-soft">
            {`curl -s localhost:3000/api/v1/check \\
  -H 'content-type: application/json' \\
  -d @draft.json | jq '.summary, .sendWindow'

# right before sending: the hotel, segment and day it goes out
curl -s -G "localhost:3000/api/v1/approvals/$SHA" \\
  -d sendDate=2026-11-27 -d propertyId=$HOTEL -d segment=members \\
  | jq '{sendable, blockers}'`}
          </pre>
        </div>
        <div className="border-t border-line pt-4 text-sm leading-6 text-ink-soft">
          <p className="font-semibold text-ink">What production would add</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>Service credentials (or SSO-issued tokens) and per-client rate limits — this demo has no authentication.</li>
            <li>A campaign identifier shared with the email platform, so the pre-send check names the campaign instead of its hotel and segment.</li>
            <li>The registry fed by connectors to the systems of record instead of sample files.</li>
            <li>A versioning policy: v1 fields are only ever added, never renamed or removed.</li>
            <li>Request bodies are capped at {MAX_BODY_BYTES / 1024} KB; promotional emails carry no guest data, so no PII flows through the check.</li>
            <li>The LLM extraction pass as an opt-in for the long tail, still verified by the same deterministic checker.</li>
          </ul>
        </div>
      </section>
    </>
  );
}
