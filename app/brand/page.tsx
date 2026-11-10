import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { BrandChip } from "@/components/badges";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { brands } from "@/data/brands";
import { brandPackAdditions } from "@/data/brand-packs";
import { enterprise } from "@/data/brand-packs/enterprise";
import { pastEmails } from "@/data/past-emails";
import { VOICE_FLOOR } from "@/lib/voice/fidelity";
import { TONE_CITATION, TONE_DIMENSIONS } from "@/lib/voice/tone";
import { VoiceProfileForm } from "@/components/brand/voice-profile-form";
import type { BrandZones } from "@/lib/domain/schemas";

export const metadata: Metadata = { title: "Brand voice & fidelity" };

const DEFINITIONS = [
  {
    term: "Claim",
    body: "Any price, fee, offer, loyalty perk, hotel fact or link in the email. Every claim needs an approved source that applies to this hotel and region and is valid on the send, booking and stay dates.",
  },
  {
    term: "Brand voice",
    body: "The brand's consistent personality in writing — tone, vocabulary, rhythm, topics, and what it never says — captured as a voice profile per brand.",
  },
  {
    term: "Brand fidelity",
    body: "Factual fidelity (a gate) + voice fidelity (a score) + compliance (a gate). An email with an unverified claim or a compliance issue can't be “on brand”, however it sounds.",
  },
];

/** Display labels for each creative-latitude zone; a new zone key fails typecheck until it gets a label here. */
const ZONE_LABEL: Record<keyof BrandZones, string> = {
  prices: "Prices",
  fees: "Fees",
  offerTerms: "Offer terms",
  footer: "Footer",
  offerFraming: "Offer framing",
  cta: "Call to action (CTA)",
  subjectLine: "Subject line",
  imagery: "Imagery",
};

/** Joins rule strings with "; " after stripping each one's trailing period, so punctuation is never doubled. */
const joinRules = (items: readonly string[]) => items.map((item) => item.trim().replace(/[.;,\s]+$/, "")).join("; ");

export default function BrandPage() {
  return (
    <>
      <PageHeader
        eyebrow="Brand voice & fidelity"
        title="Sounding like the brand is not the same as being on brand"
        description="Three definitions the whole tool is built on, the two voice profiles, and how voice shaped the design. Voice profiles are the team's interpretation of public positioning, not Marriott brand standards."
      />

      <section aria-labelledby="defs-h">
        <h2 id="defs-h" className="sr-only">
          Definitions
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {DEFINITIONS.map((d) => (
            <div key={d.term} className="rounded-xl border border-line bg-paper p-5">
              <p className="text-[11px] font-semibold tracking-wider text-accent uppercase">Definition</p>
              <p className="mt-1 text-lg font-semibold text-ink">{d.term}</p>
              <p className="mt-2 text-sm leading-6 text-ink-soft">{d.body}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 grid items-stretch gap-2 rounded-xl border border-line bg-canvas p-4 text-sm md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
          {[
            ["Factual fidelity", "Gate", "Every claim PASSes against an approved, current, in-scope source."],
            ["+", "", ""],
            ["Voice fidelity", "Score 1–5", "Six deterministic mechanics checks and four tone positions versus the brand's profile. Required elements are checked by the compliance gate."],
            ["+", "", ""],
            ["Compliance", "Gate", "No legal-rule, fee-disclosure, other-brand naming or unapproved-link issue."],
            ["=", "", ""],
            ["On brand", "", `Both gates pass and the voice score is at least ${VOICE_FLOOR}/5 (team policy).`],
          ].map(([t, k, b], i) =>
            k || b ? (
              <div key={i} className="rounded-lg bg-paper px-3 py-2 ring-1 ring-line">
                <p className="font-semibold text-ink">
                  {t} {k && <span className="ml-1 rounded bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-ink-soft ring-1 ring-line">{k}</span>}
                </p>
                <p className="mt-0.5 text-xs leading-5 text-ink-soft">{b}</p>
              </div>
            ) : (
              <div key={i} aria-hidden className="flex items-center justify-center text-lg font-semibold text-muted">
                {t}
              </div>
            ),
          )}
        </div>
      </section>

      <section aria-labelledby="enterprise-h" className="mt-10 rounded-xl border border-line bg-paper p-5">
        <h2 id="enterprise-h" className="text-lg font-semibold text-ink">Enterprise layer and brand additions</h2>
        <p className="mt-2 text-sm leading-6 text-ink-soft">{enterprise.groundedIn} Brand packs add rules; they cannot remove the enterprise layer. Property exceptions remain in the source registry.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">Shared enterprise guidance</h3>
            <dl className="mt-2 space-y-2 text-sm text-ink-soft">
              <div><dt className="font-medium text-ink">Do</dt><dd>{joinRules(enterprise.voiceDo)}</dd></div>
              <div><dt className="font-medium text-ink">Do not</dt><dd>{joinRules(enterprise.voiceDont)}</dd></div>
              <div><dt className="font-medium text-ink">Banned phrases</dt><dd>{joinRules(enterprise.bannedPhrases)}</dd></div>
              <div><dt className="font-medium text-ink">IP rules</dt><dd>{joinRules(enterprise.ipRules)}</dd></div>
              <div><dt className="font-medium text-ink">Required elements</dt><dd>{joinRules(enterprise.requiredElements.map((item) => item.label))}</dd></div>
              <div><dt className="font-medium text-ink">Retired names</dt><dd>{enterprise.retiredNames.map((item) => `${item.term} → ${item.replacement}`).join("; ")} (verified against {enterprise.retiredNamesSourceId})</dd></div>
            </dl>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">Each brand adds</h3>
            <ul className="mt-2 space-y-3 text-sm text-ink-soft">
              {brandPackAdditions.map((pack) => (
                <li key={pack.id} className="rounded-lg bg-canvas p-3 ring-1 ring-line">
                  <p className="font-semibold text-ink">{pack.name}</p>
                  <dl className="mt-2 space-y-1.5">
                    <div><dt className="font-medium text-ink">Do</dt><dd>{joinRules(pack.voiceDo)}</dd></div>
                    <div><dt className="font-medium text-ink">Avoid</dt><dd>{joinRules(pack.voiceDont)}</dd></div>
                    <div><dt className="font-medium text-ink">Banned phrases</dt><dd>{joinRules(pack.bannedPhrases)}</dd></div>
                    <div><dt className="font-medium text-ink">IP rules</dt><dd>{joinRules(pack.ipRules)}</dd></div>
                    <div><dt className="font-medium text-ink">Additional required elements</dt><dd>{pack.requiredElements.length ? joinRules(pack.requiredElements.map((item) => item.label)) : "None"}</dd></div>
                  </dl>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <h3 className="mt-6 text-sm font-semibold text-ink">Creative latitude by email element</h3>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-sm"><thead><tr className="border-b border-line text-ink"><th className="py-2 pr-4">Element</th><th className="py-2 pr-4">Enterprise zone</th>{brands.map((brand) => <th key={brand.id} className="py-2 pr-4">{brand.name}</th>)}</tr></thead>
            <tbody>{(Object.entries(enterprise.zones) as Array<[keyof BrandZones, string]>).map(([element, zone]) => <tr key={element} className="border-b border-line/60"><th className="py-2 pr-4 font-medium text-ink">{ZONE_LABEL[element]}</th><td className="py-2 pr-4 capitalize text-ink-soft">{zone}</td>{brands.map((brand) => <td key={brand.id} className="py-2 pr-4 capitalize text-ink-soft">{brand.zones[element]}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">Locked: source values or approved copy. Guided: brand copy templates. Free: subject wording and imagery, with factual claims still sourced. Brands may tighten a zone.</p>
      </section>

      <section aria-labelledby="rubric-layers-h" className="mt-10 rounded-xl border border-line bg-paper p-5">
        <h2 id="rubric-layers-h" className="text-lg font-semibold text-ink">Two layers of the voice rubric</h2>
        <p className="mt-2 text-sm leading-6 text-ink-soft">Mechanics checks brand vocabulary, banned phrases, sentence rhythm, exclamation density, second-person address and register with deterministic rules. Tone locates the copy on four five-point scales. In sample-data mode, tone positions are lexical heuristic estimates; with a configured LLM, they are model assessments. Every row shows evidence and coaching. The voice score never changes a claim verdict.</p>
        <p className="mt-2 text-sm text-ink-soft">Tone framework: <a className="text-accent underline" href={TONE_CITATION.url}>{TONE_CITATION.title}</a>, {TONE_CITATION.author}, Nielsen Norman Group ({TONE_CITATION.date}). The targets below are this team&apos;s interpretation of public positioning, not Marriott brand standards.</p>
      </section>

      <section aria-labelledby="profiles-h" className="mt-10">
        <h2 id="profiles-h" className="mb-1 text-lg font-semibold text-ink">
          Voice profiles, side by side
        </h2>
        <p className="mb-4 text-sm text-muted">Team&apos;s interpretation of public positioning. W is bold, playful, nightlife/design-led and punchy; Courtyard is practical, upbeat, efficient and plain-spoken.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {brands.map((b) => {
            const example = pastEmails.find((e) => e.brandId === b.id);
            return (
              <Card key={b.id}>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <BrandChip brandId={b.id} />
                    <CardTitle>{b.name}</CardTitle>
                  </div>
                  <p className="mt-1 text-sm text-ink-soft">{b.positioning}</p>
                </CardHeader>
                <CardBody className="space-y-4 text-sm">
                  <div className="flex flex-wrap gap-1.5">
                    {b.voiceDescriptors.map((d) => (
                      <span key={d} className="rounded-full bg-canvas px-2.5 py-0.5 text-xs text-ink-soft ring-1 ring-line">
                        {d}
                      </span>
                    ))}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-pass uppercase">Do</p>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-soft">
                        {b.voiceDo.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-xs font-semibold tracking-wide text-escalate uppercase">Never</p>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-soft">
                        {b.voiceDont.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <dl className="grid grid-cols-[140px_1fr] gap-x-3 gap-y-1.5 text-xs">
                    <dt className="text-muted">Banned phrases</dt>
                    <dd className="text-ink-soft">{b.bannedPhrases.join(", ")}</dd>
                    <dt className="text-muted">Signature terms</dt>
                    <dd className="text-ink-soft">{b.exclusiveTerms.join(", ")} — flagged if they appear in another brand&apos;s email</dd>
                    <dt className="text-muted">Rhythm</dt>
                    <dd className="text-ink-soft">
                      ≤ {b.style.maxAvgSentenceWords} words per sentence on average · ≤ {b.style.maxExclamationsPer100Words} exclamations per 100 words
                      {b.style.secondPersonExpected ? " · talks to “you”" : ""}
                    </dd>
                  </dl>
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Tone targets</h3>
                    <ul className="mt-2 space-y-2 text-xs text-ink-soft">
                      {TONE_DIMENSIONS.map((dim) => {
                        const setting = b.toneTargets[dim.id];
                        return <li key={dim.id}><strong>{dim.label}: {setting.target}/5</strong> <span>({dim.first} → {dim.second})</span><br />{setting.rationale}<br /><span className="text-muted">{setting.groundedIn}</span></li>;
                      })}
                    </ul>
                  </div>
                  {example && (
                    <figure className="rounded-lg bg-canvas p-3 ring-1 ring-line">
                      <figcaption className="text-[11px] font-semibold tracking-wide text-muted uppercase">From the approved past emails library (voice example)</figcaption>
                      <p className="mt-1 font-medium text-ink">{example.subject}</p>
                      <p className="mt-1 text-xs leading-5 whitespace-pre-line text-ink-soft">{example.body}</p>
                    </figure>
                  )}
                  <p className="text-[11px] text-muted">{b.voiceNote}</p>
                </CardBody>
              </Card>
            );
          })}
        </div>
      </section>

      <VoiceProfileForm brands={brands.map((brand) => ({ id: brand.id, name: brand.name }))} />

      <section aria-labelledby="design-h" className="mt-10">
        <h2 id="design-h" className="mb-3 text-lg font-semibold text-ink">
          How voice shaped the design
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            [
              "Per-brand templates",
              "The drafter writes from each brand's profile: punchy second-person lines for W, practical complete sentences for Courtyard, plus approved past emails as voice-only examples — never as a source of facts.",
            ],
            [
              "Other-brand term detection",
              "Signature vocabulary is brand-exclusive. “W Insider” in a Courtyard email, or “The Bistro” in a W email, contradicts the brand rule and escalates; so does a link to the other brand's website.",
            ],
            [
              "Voice never overrides facts",
              "The voice score is secondary and never approves anything. The verifier is independent of the drafter, and an energetic voice can't turn an unverified price or perk into a PASS — the gates decide first.",
            ],
          ].map(([t, b]) => (
            <div key={t} className="rounded-xl border border-line bg-paper p-5">
              <p className="text-sm font-semibold text-ink">{t}</p>
              <p className="mt-1 text-sm leading-6 text-muted">{b}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted">
          Try it: the <Link className="text-accent underline" href="/evaluate/blind">brand blind test</Link> measures whether reviewers can tell W from Courtyard (target ≥ 80%), and the{" "}
          <Link className="text-accent underline" href="/evaluate/rubric">printable voice rubric</Link> shows how voice is scored.
        </p>
      </section>
    </>
  );
}
