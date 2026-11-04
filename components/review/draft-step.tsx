"use client";

import { useRef, useState } from "react";
import type { Campaign, EmailDraft } from "@/lib/domain/schemas";
import { RISKS, type RiskKind } from "@/lib/generate/template";
import { locate, type PreflightIssue } from "@/lib/review/preflight";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { PreflightPanel } from "./preflight";
import type { GeneratorInfo } from "./state";
import { canonicalizeHtmlAction } from "@/app/actions/review";

const field =
  "w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-sm text-ink shadow-xs focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30";

export function DraftStep({
  campaign,
  draft,
  origin,
  generator,
  generating,
  llm,
  modeNote,
  onDraft,
  onGenerate,
  onPasteMode,
  onBack,
  onNext,
}: {
  campaign: Campaign;
  draft: EmailDraft;
  origin: "scenario" | "generated" | "pasted" | null;
  generator: GeneratorInfo | null;
  generating: boolean;
  llm: boolean;
  modeNote?: string;
  onDraft: (d: EmailDraft) => void;
  onGenerate: (risk: RiskKind | null) => void;
  onPasteMode: () => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const [tab, setTab] = useState<"generate" | "paste">(origin === "pasted" ? "paste" : "generate");
  const [risk, setRisk] = useState<RiskKind | "">("");
  const [showPasteHtml, setShowPasteHtml] = useState(false);
  const [rawHtml, setRawHtml] = useState("");
  const [converting, setConverting] = useState(false);
  const [convertNote, setConvertNote] = useState<string | null>(null);
  const [convertError, setConvertError] = useState<string | null>(null);

  const handleConvertHtml = async () => {
    if (!rawHtml.trim()) return;
    setConverting(true);
    setConvertError(null);
    try {
      const res = await canonicalizeHtmlAction({
        campaign,
        html: rawHtml,
        subject: draft.subject,
      });
      onDraft({
        subject: res.draft.subject || draft.subject,
        preheader: res.draft.preheader || draft.preheader,
        body: res.draft.body,
      });
      const s = res.summary;
      const note = `Found ${s.links} link${s.links === 1 ? "" : "s"}, ${s.imageAltTexts} image alt text${s.imageAltTexts === 1 ? "" : "s"}, ${s.hiddenBlocks} hidden text block${s.hiddenBlocks === 1 ? "" : "s"}, and ${s.mergeFields} merge field${s.mergeFields === 1 ? "" : "s"}.${s.imagesWithoutAlt ? ` ${s.imagesWithoutAlt} image${s.imagesWithoutAlt === 1 ? " has" : "s have"} no alt text: check ${s.imagesWithoutAlt === 1 ? "it" : "them"} by eye, since text inside an image can't be checked.` : ""}`;
      setConvertNote(note);
    } catch (err: unknown) {
      setConvertError(err instanceof Error ? err.message : "Failed to convert HTML");
    } finally {
      setConverting(false);
    }
  };

  const empty = !draft.subject.trim() && !draft.body.trim();
  const subjectRef = useRef<HTMLInputElement>(null);
  const preheaderRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const showInDraft = (issue: PreflightIssue) => {
    const el = { subject: subjectRef, preheader: preheaderRef, body: bodyRef }[issue.part].current;
    const at = el && locate(el.value, issue);
    if (!el || !at) return;
    el.focus();
    el.setSelectionRange(at.start, at.end);
  };
  return (
    // The editor spans both rows on wide screens, so the pre-flight sits beside the text it describes.
    <div className="grid gap-6 lg:grid-cols-3 lg:grid-rows-[auto_1fr]">
      <Card className="lg:col-span-1">
        <CardHeader>
          <CardTitle>Step 3 · Draft</CardTitle>
          <p className="mt-1 text-sm text-muted">Generate a starting draft from approved sources, or paste copy written by property staff.</p>
        </CardHeader>
        <CardBody className="space-y-4">
          <div role="tablist" aria-label="Draft source" className="grid grid-cols-2 rounded-lg bg-canvas p-1 ring-1 ring-line">
            {(["generate", "paste"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                type="button"
                aria-selected={tab === t}
                onClick={() => {
                  setTab(t);
                  if (t === "paste") onPasteMode();
                }}
                className={cn("rounded-md px-3 py-1.5 text-sm font-medium", tab === t ? "bg-paper text-ink shadow-sm" : "text-muted hover:text-ink")}
              >
                {t === "generate" ? "Generate draft" : "Paste my own"}
              </button>
            ))}
          </div>
          {tab === "generate" ? (
            <div className="space-y-3">
              <p className="text-sm text-ink-soft">
                {llm ? "LLM drafting constrained to in-scope approved sources (falls back to templates on error)." : "Template generator (sample-data mode): fills brand templates only with values from in-scope approved sources."}
              </p>
              <details className="rounded-lg border border-line px-3 py-2">
                <summary className="cursor-pointer text-xs font-medium text-ink-soft">Try a review scenario: add a mistake</summary>
                <div className="mt-2">
                  <label htmlFor="risk" className="mb-1 block text-xs font-medium text-ink-soft">Mistake to add</label>
                  <select id="risk" value={risk} onChange={(e) => setRisk(e.target.value as RiskKind | "")} className={cn(field, "h-10 py-0")}>
                    <option value="">None — clean draft</option>
                    {Object.entries(RISKS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
              </details>
              <Button onClick={() => onGenerate(risk || null)} disabled={generating} className="w-full">
                {generating ? "Generating…" : origin === "generated" ? "Regenerate draft" : "Generate draft"}
              </Button>
              {generator && (
                <div className="rounded-lg bg-canvas p-3 text-xs leading-5 text-ink-soft ring-1 ring-line">
                  <p className="font-semibold text-ink">Generator tags (not trusted)</p>
                  <p>
                    The {generator.generator === "llm" ? "LLM" : "template"} generator says it used {generator.usedSourceIds.length} source(s). The verifier ignores these tags
                    and re-extracts every claim from the final text.
                  </p>
                  {generator.notes.map((n) => (
                    <p key={n} className="mt-1 text-clarify">
                      • {n}
                    </p>
                  ))}
                </div>
              )}
              {modeNote && <p className="text-xs text-clarify">{modeNote}</p>}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-ink-soft">
                Paste the subject, preheader and body exactly as the property team wrote them. Franchise staff often write their own promos — ClaimCheck checks them the same way.
              </p>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowPasteHtml((prev) => !prev)}
                className="w-full text-xs"
              >
                {showPasteHtml ? "Hide HTML" : "Paste HTML"}
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      <Card className="lg:col-span-2 lg:row-span-2">
        <CardBody className="space-y-4">
          <div className="flex items-center justify-between border-b border-line pb-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Draft copy</h3>
            <Button
              type="button"
              variant="secondary"
              aria-expanded={showPasteHtml}
              aria-controls="paste-html-panel"
              onClick={() => setShowPasteHtml((prev) => !prev)}
              className="text-xs"
            >
              {showPasteHtml ? "Hide HTML" : "Paste HTML"}
            </Button>
          </div>

          {showPasteHtml && (
            <div id="paste-html-panel" className="space-y-3 rounded-lg border border-line bg-canvas p-4 ring-1 ring-line">
              <div>
                <label htmlFor="paste-html" className="mb-1 block text-xs font-medium text-ink-soft">
                  Paste HTML email
                </label>
                <textarea
                  id="paste-html"
                  rows={6}
                  className={cn(field, "font-mono text-xs")}
                  placeholder="Paste raw email HTML here…"
                  value={rawHtml}
                  onChange={(e) => setRawHtml(e.target.value)}
                />
              </div>
              <Button
                type="button"
                disabled={converting || !rawHtml.trim()}
                onClick={handleConvertHtml}
                className="w-full"
              >
                {converting ? "Converting…" : "Convert to checkable text"}
              </Button>
              {convertNote && (
                <div
                  role="status"
                  aria-live="polite"
                  aria-label="HTML conversion summary"
                  className="rounded-md border border-line bg-paper p-3 text-xs text-ink"
                >
                  <p className="font-semibold text-ink">HTML converted to checkable text:</p>
                  <p className="mt-1 text-ink-soft">{convertNote}</p>
                </div>
              )}
              {convertError && (
                <p role="alert" className="text-xs font-medium text-clarify">
                  {convertError}
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="subject" className="mb-1 block text-xs font-medium text-ink-soft">
              Subject
            </label>
            <input id="subject" ref={subjectRef} className={field} value={draft.subject} onChange={(e) => onDraft({ ...draft, subject: e.target.value })} />
          </div>
          <div>
            <label htmlFor="preheader" className="mb-1 block text-xs font-medium text-ink-soft">
              Preheader
            </label>
            <input id="preheader" ref={preheaderRef} className={field} value={draft.preheader} onChange={(e) => onDraft({ ...draft, preheader: e.target.value })} />
          </div>
          <div>
            <label htmlFor="body" className="mb-1 block text-xs font-medium text-ink-soft">
              Body
            </label>
            <textarea
              id="body"
              ref={bodyRef}
              rows={16}
              className={cn(field, "font-sans leading-6")}
              value={draft.body}
              onChange={(e) => onDraft({ ...draft, body: e.target.value })}
            />
          </div>
          <div className="flex justify-between">
            <Button variant="secondary" onClick={onBack}>
              ← Sources
            </Button>
            <Button onClick={onNext} disabled={empty}>
              Check every claim →
            </Button>
          </div>
        </CardBody>
      </Card>

      <PreflightPanel campaign={campaign} draft={draft} llm={llm} onShow={showInDraft} className="lg:col-span-1 lg:self-start" />
    </div>
  );
}
