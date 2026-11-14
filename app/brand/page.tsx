import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { BrandChip } from "@/components/badges";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { brands } from "@/data/brands";
import { brandPackAdditions } from "@/data/brand-packs";
import { enterprise } from "@/data/brand-packs/enterprise";
import { pastEmails } from "@/data/past-emails";
import { VOICE_FLOOR } from "@/lib/voice/fidelity";
import separation from "@/eval-results/voice-separation.json";
import { TONE_CITATION, TONE_DIMENSIONS } from "@/lib/voice/tone";
import { VoiceProfileForm } from "@/components/brand/voice-profile-form";
import type { BrandZones } from "@/lib/domain/schemas";

export const metadata: Metadata = { title: "Brand voice & fidelity" };

/** Development drafts for the floor sweep: the demo group and the development corpus sets, pooled. */
const DEV_GROUPS = [separation.groups.demo, separation.groups.development];
const DEV_N = DEV_GROUPS.reduce((n, g) => n + g.total.n, 0);
const DEV_SWEEP = separation.groups.development.sweep.map(({ floor }) => ({
  floor,
  ownPass: DEV_GROUPS.reduce((n, g) => n + (g.sweep.find((r) => r.floor === floor)?.ownPass ?? 0), 0),
  otherPass: DEV_GROUPS.reduce((n, g) => n + (g.sweep.find((r) => r.floor === floor)?.otherPass ?? 0), 0),
}));
const BLIND_AT_FLOOR = separation.groups.blind.sweep.find((r) => r.floor === VOICE_FLOOR);
const ofN = (k: number, n: number) => `${k} of ${n} (${n ? Math.round((k / n) * 100) : 0}%)`;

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
        rule={false}
        title="Sounding like the brand is not the same as being on brand"
        description="Three definitions the whole tool is built on, the two voice profiles, and how voice shaped the design. Voice profiles are the team's interpretation of public positioning, not Marriott brand standards."
      />

      <section aria-labelledby="defs-h">
        <h2 id="defs-h" className="sr-only">
          Definitions
        </h2>
        <div className="grid gap-8 border-y border-line py-6 md:grid-cols-3">
          {DEFINITIONS.map((d) => (
            <div key={d.term} className="border-l border-line pl-4 first:border-l-0 first:pl-0">
              <h3 className="font-heading text-lg text-ink">{d.term}</h3>
              <p className="mt-2 text-sm leading-6 text-ink-soft">{d.body}</p>
            </div>
          ))}
        </div>
        <div className="grid items-stretch gap-2 border-b border-line py-5 text-sm md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
          {[
            ["Factual fidelity", "Gate", "Every claim PASSes against an approved, current, in-scope source."],
            ["+", "", ""],
            ["Voice fidelity", "Score 1–5", "Six rule-based mechanics checks plus up to four tone scales, against the brand's profile. In sample-data mode a tone scale is scored only when the rules find cue words for it; with a model configured, all four are assessed. Required elements are checked by the compliance gate."],
            ["+", "", ""],
            ["Compliance", "Gate", "No legal-rule, fee-disclosure, other-brand naming or unapproved-link issue."],
            ["=", "", ""],
            ["On brand", "", `Both gates pass and the voice score is at least ${VOICE_FLOOR.toFixed(1)}/5 (team policy, advisory).`],
          ].map(([t, k, b], i) =>
            k || b ? (
              <div key={i} className="px-3 py-2">
                <p className="font-semibold text-ink">
                  {t} {k && <Badge className="ml-1">{k}</Badge>}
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

      <section aria-labelledby="enterprise-h" className="mt-14">
        <h2 id="enterprise-h" className="text-lg font-semibold text-ink">Enterprise layer and brand additions</h2>
        <p className="mt-2 max-w-[70ch] text-sm leading-6 text-ink-soft">{enterprise.groundedIn} Brand packs add rules; they cannot remove the enterprise layer. Property exceptions remain in the source registry.</p>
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
                <li key={pack.id} className="border-t border-line py-3">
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
        <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Creative latitude by email element table">
          <table className="w-full text-left text-sm"><thead><tr className="border-y border-line bg-canvas font-label text-xs text-muted"><th className="py-2 pr-4">Element</th><th className="py-2 pr-4">Enterprise zone</th>{brands.map((brand) => <th key={brand.id} className="py-2 pr-4">{brand.name}</th>)}</tr></thead>
            <tbody>{(Object.entries(enterprise.zones) as Array<[keyof BrandZones, string]>).map(([element, zone]) => <tr key={element} className="border-b border-line"><th className="py-2 pr-4 font-medium text-ink">{ZONE_LABEL[element]}</th><td className="py-2 pr-4 capitalize text-ink-soft">{zone}</td>{brands.map((brand) => <td key={brand.id} className="py-2 pr-4 capitalize text-ink-soft">{brand.zones[element]}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">Locked: source values or approved copy. Guided: brand copy templates. Free: subject wording and imagery, with factual claims still sourced. Brands may tighten a zone.</p>
      </section>

      <section aria-labelledby="rubric-layers-h" className="mt-14 border-t border-line pt-8">
        <h2 id="rubric-layers-h" className="text-lg font-semibold text-ink">Two layers of the voice rubric</h2>
        <p className="mt-2 text-sm leading-6 text-ink-soft">Mechanics checks brand vocabulary, banned phrases, sentence rhythm, exclamation density, second-person address and register with deterministic rules. Tone locates the copy on four five-point scales. In sample-data mode, a tone position is a lexical estimate from cue words; a scale with no cue words is shown as not assessed and left out of the score, so the score is the mean of the six mechanics checks and the tone scales that were assessed. With a configured LLM, all four scales are model assessments. Every row shows evidence and coaching. The voice score never changes a claim verdict.</p>
        <p className="mt-2 text-sm text-ink-soft">Tone framework: <a className="text-accent underline" href={TONE_CITATION.url}>{TONE_CITATION.title}</a>, {TONE_CITATION.author}, Nielsen Norman Group ({TONE_CITATION.date}). The targets below are this team&apos;s interpretation of public positioning, not Marriott brand standards.</p>
      </section>

      <section id="voice-floor" aria-labelledby="voice-floor-h" className="mt-10 border-t border-line pt-8">
        <h2 id="voice-floor-h" className="text-lg font-semibold text-ink">How the voice floor was set</h2>
        <p className="mt-2 max-w-[70ch] text-sm leading-6 text-ink-soft">The floor is {VOICE_FLOOR.toFixed(1)}/5. It decides only whether a draft gets the &ldquo;on brand&rdquo; label. It is advisory and never blocks approval; the factual and compliance gates do. To choose it, every development draft was scored twice: on its own brand&apos;s profile, and on the other brand&apos;s profile (the highest score on any other registered brand). A useful floor is one most drafts reach on their own profile and few reach on the other.</p>
        <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label="Voice floor sweep table">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-y border-line bg-canvas font-label text-xs text-muted"><th className="py-2 pr-4">Floor</th><th className="py-2 pr-4">Drafts that reach it on their own brand&apos;s profile</th><th className="py-2 pr-4">Drafts that reach it on the other brand&apos;s profile</th></tr></thead>
            <tbody>{DEV_SWEEP.map((row) => (
              <tr key={row.floor} className="border-b border-line">
                <th className="py-2 pr-4 font-medium text-ink tabular-nums">{row.floor.toFixed(1)}{row.floor === VOICE_FLOOR && <span className="ml-2 font-label text-xs font-normal text-muted">current floor</span>}</th>
                <td className="py-2 pr-4 tabular-nums text-ink-soft">{ofN(row.ownPass, DEV_N)}</td>
                <td className="py-2 pr-4 tabular-nums text-ink-soft">{ofN(row.otherPass, DEV_N)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">{DEV_N} development drafts: the demo scenarios, their template drafts, the approved past emails, the own-voice voice examples and every test corpus set except the blind one. Source: eval-results/voice-separation.json (npm run eval:voice-separation).</p>
        {BLIND_AT_FLOOR && <p className="mt-3 max-w-[70ch] text-sm leading-6 text-ink-soft">Blind set (Holdout R), scored once and reported as it came out: at {VOICE_FLOOR.toFixed(1)}, {ofN(BLIND_AT_FLOOR.ownPass, separation.groups.blind.total.n)} drafts reach the floor on their own brand&apos;s profile and {ofN(BLIND_AT_FLOOR.otherPass, separation.groups.blind.total.n)} on the other brand&apos;s profile.</p>}
        <p className="mt-3 max-w-[70ch] text-sm leading-6 text-ink-soft">Limits: these scores come from the rule-based scorer. The corpus emails were written to test claim checking, not voice. No human voice ratings have been collected yet (eval-results/voice-calibration.json records no human scores), so the scorer has not been checked against people. The floor is a working value for this proof of concept, to be confirmed with the sponsor.</p>
        <p className="mt-2 max-w-[70ch] text-sm leading-6 text-ink-soft">Earlier builds used 3.0. Every draft reached it, including drafts scored against the wrong brand.</p>
      </section>

      <section aria-labelledby="profiles-h" className="mt-10">
        <h2 id="profiles-h" className="mb-1 text-lg font-semibold text-ink">
          Voice profiles, side by side
        </h2>
        <p className="mb-4 text-sm text-muted">Team&apos;s interpretation of public positioning. W is bold, playful, nightlife/design-led and punchy; Courtyard is practical, upbeat, efficient and plain-spoken. To see the two voices on the same message, with the facts held fixed, open <Link className="text-accent underline" href="/voice">Same facts, different voice</Link>.</p>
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
                      <Badge key={d}>{d}</Badge>
                    ))}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="font-label text-xs text-pass">Do</p>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-soft">
                        {b.voiceDo.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-label text-xs text-escalate">Never</p>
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
                    <figure className="border-t border-line py-3">
                      <figcaption className="font-label text-xs text-muted">From the approved past emails library (voice example)</figcaption>
                      <p className="mt-1 font-medium text-ink">{example.subject}</p>
                      <p className="mt-1 text-xs leading-5 whitespace-pre-line text-ink-soft">{example.body}</p>
                    </figure>
                  )}
                  <p className="text-xs text-muted">{b.voiceNote}</p>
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
        <div className="grid gap-6 border-t border-line pt-5 md:grid-cols-3">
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
            <div key={t} className="border-l border-line pl-4 first:border-l-0 first:pl-0">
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
