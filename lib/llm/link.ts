import { z } from "zod";
import { findProperty, staticRegistry, type Registry } from "@/lib/domain/registry";
import { LinkRelation, type Campaign, type EmailPart } from "@/lib/domain/schemas";
import { groupedCatalogText, type CatalogEntry } from "@/lib/link/catalog";
import { structured, type LlmResult } from "./client";
import { tunedLinkModel } from "./config";
import { VLLM_MIN_MAX_TOKENS, vllmJson } from "./vllm";

/**
 * Source linking, the model's half: for each statement that no wording rule tied to a registry record, the model names
 * the catalog record(s) it relies on and whether they say the same thing. It never decides a verdict: lib/link/decide.ts
 * does, with deterministic guards, and only a CLARIFY / NO_SOURCE result can change.
 */

export const LINK_SYSTEM_PROMPT =
  "You help a compliance checker for hotel marketing emails. You get a numbered catalog of facts from the hotel group's records, each with a key such as F12, and numbered statements from one email, each with the sentence it comes from. " +
  "The catalog has two groups: first the records for the email's own hotel, its brand and the whole group, then the records that belong to other hotels, brands or regions. " +
  "For each statement, find the catalog record or records (at most 3) that state the same fact about the same hotel, and give their keys. " +
  "Prefer a record from the first group when it states the same fact; choose a record from the second group only when the statement is clearly about that other hotel, brand or offer. " +
  'Answer relation "same" when the records state the same fact as the statement. ' +
  'Answer "conflicts" when a record covers the same subject but says something different: another amount, time, day, date or condition, free versus charged, allowed versus not allowed, or another hotel; give that record\'s key. ' +
  'Answer "not_covered" with no keys when no record covers the statement. ' +
  'A statement that is only a heading, a greeting or a call to action, with no factual content, is "not_covered". ' +
  'Never guess: if no record clearly covers the statement, answer "not_covered". Judge only what the records say, not whether they are current. Answer for every statement number.';

/**
 * The prompt the fine-tuned linking model was trained and scored with: the prompt above plus three rules, to the byte
 * (the closing line break included). Changing it means the model is asked something it was not trained on.
 */
export const TUNED_LINK_SYSTEM_PROMPT = `${LINK_SYSTEM_PROMPT}

More rules:
- A statement that follows from the records by simple arithmetic (rate plus fee, several nights, a discount) or by applying a limit, date or member level counts as "same" when it is correct and "conflicts" when it is wrong. Give the key of every record needed to work it out.
- Dates in the records include their first and last day. A price with an offer means the room rate after the discount, without the destination fee.
- If part of a statement is supported but it also adds a detail no record mentions, answer "not_covered" with no keys.
`;

/** The closing line of the fine-tuned model's user message, as in its training rows. */
export const TUNED_LINK_REPLY = 'Reply with JSON only: {"links": [{"n": 1, "keys": ["F12"], "relation": "same"}]}, one entry for every statement.';

/** Statements per model call; long lists are sent in batches of this size (the catalog goes with every batch). */
export const LINK_BATCH = 10;
/** Most records one statement may rely on. */
export const MAX_LINK_KEYS = 3;

const LinkOut = z.object({
  links: z.array(z.object({ n: z.number().int(), keys: z.array(z.string()), relation: LinkRelation })),
});

export interface LinkItem {
  part: EmailPart;
  /** The claim's text. */
  text: string;
  /** The full sentence it is in. */
  sentence: string;
}

export interface LinkAnswer {
  /** Index into the items passed in. */
  index: number;
  /** Known catalog keys only, at most MAX_LINK_KEYS, in the model's order. */
  keys: string[];
  relation: LinkRelation;
}

const quote = (s: string) => `"${s.replace(/\s+/g, " ").trim()}"`;

/** Rough prompt size in tokens, for a local server's context window (about 3.5 characters a token, rounded up). */
function contextFor(system: string, user: string, maxTokens: number): number {
  const need = Math.ceil((system.length + user.length) / 3) + maxTokens + 512;
  return Math.ceil(need / 4096) * 4096;
}

/** Fail-closed order of link relations: a statement answered twice keeps the one that clears it least. */
const RELATION_RANK: Record<LinkAnswer["relation"], number> = { not_covered: 0, same: 1, conflicts: 2 };

/**
 * Two answers the model gave for one statement, merged fail-closed (as triage merges its own duplicates): "conflicts"
 * beats "same" beats "not covered", whatever order they were written in, and the keys are united (at most MAX_LINK_KEYS).
 */
function mergeAnswers(a: LinkAnswer, b: LinkAnswer): LinkAnswer {
  const keys = [...new Set([...a.keys, ...b.keys])].slice(0, MAX_LINK_KEYS);
  const relation = RELATION_RANK[b.relation] > RELATION_RANK[a.relation] ? b.relation : a.relation;
  return { index: a.index, keys, relation: keys.length ? relation : "not_covered" };
}

/**
 * One batch's user message. The fine-tuned model saw every batch numbered from 1 and closed by its reply line; the other
 * providers get the numbering of the whole list and the output schema separately. `first` is the first statement's number.
 */
export function linkUserMessage(header: string, batch: LinkItem[], first: number, closing?: string): string {
  const lines = batch.map((it, j) => `${first + j}. Statement: ${quote(it.text)}\n   Sentence: ${quote(it.sentence)}`);
  return `${header}\n\nStatements ${first} to ${first + batch.length - 1}:\n${lines.join("\n")}${closing ? `\n\n${closing}` : ""}`;
}

/** What every batch opens with: the campaign and the whole catalog. */
export function linkHeader(catalog: CatalogEntry[], campaign: Campaign, registry: Registry): string {
  const property = findProperty(campaign.propertyId, registry);
  const brand = registry.brands.find((b) => b.id === campaign.brandId)?.name;
  return `This email is for: ${property?.name ?? campaign.propertyId}${brand ? ` (${brand})` : ""}, region ${campaign.region}. Send date: ${campaign.sendDate}.\n\nCatalog:\n${groupedCatalogText(catalog, campaign, registry)}`;
}

/**
 * The fine-tuned linking model's call: its own prompt and message layout, then the same validated answer shape. The guards
 * in lib/link/decide.ts judge what it proposes exactly as they judge any other model's proposal.
 */
function askTunedModel(tuned: { model: string; url: string }, header: string, batch: LinkItem[]): Promise<LlmResult<z.infer<typeof LinkOut>>> {
  const messages = [
    { role: "system" as const, content: TUNED_LINK_SYSTEM_PROMPT },
    { role: "user" as const, content: linkUserMessage(header, batch, 1, TUNED_LINK_REPLY) },
  ];
  return vllmJson(LinkOut, messages, { ...tuned, linking: true, maxTokens: VLLM_MIN_MAX_TOKENS });
}

/**
 * Ask the model, in sequential batches, which catalog records each statement relies on. Any failed call fails the whole
 * pass (the caller then keeps the unlinked verdicts). Unknown keys are dropped; an unanswered statement is "not_covered";
 * a statement answered twice keeps the merged, fail-closed answer (`mergeAnswers`).
 */
export async function llmLinkClaims(items: LinkItem[], catalog: CatalogEntry[], campaign: Campaign, registry: Registry = staticRegistry): Promise<LlmResult<LinkAnswer[]>> {
  if (!items.length) return { ok: true, value: [] };
  const known = new Set(catalog.map((e) => e.key));
  const header = linkHeader(catalog, campaign, registry);
  const tuned = tunedLinkModel();
  const answers = new Map<number, LinkAnswer>();
  // Sequential: a local server answers one request at a time, and each call has its own timeout.
  for (let i = 0; i < items.length; i += LINK_BATCH) {
    const batch = items.slice(i, i + LINK_BATCH);
    const user = linkUserMessage(header, batch, i + 1);
    // At least 1,000: a one-statement batch used to get 280, too little once a hosted model's reasoning shares the budget.
    const maxTokens = Math.max(1000, 200 + 80 * batch.length);
    const r = tuned ? await askTunedModel(tuned, header, batch) : await structured(LinkOut, LINK_SYSTEM_PROMPT, user, maxTokens, { contextTokens: contextFor(LINK_SYSTEM_PROMPT, user, maxTokens) });
    if (!r.ok) return r;
    for (const a of r.value.links) {
      const index = tuned ? i + a.n - 1 : a.n - 1;
      if (index < i || index >= i + batch.length) continue;
      const keys = [...new Set(a.keys.map((k) => k.trim().toUpperCase()).filter((k) => known.has(k)))].slice(0, MAX_LINK_KEYS);
      const answer: LinkAnswer = { index, keys, relation: keys.length ? a.relation : "not_covered" };
      const earlier = answers.get(index);
      answers.set(index, earlier ? mergeAnswers(earlier, answer) : answer);
    }
  }
  return { ok: true, value: items.map((_, index) => answers.get(index) ?? { index, keys: [], relation: "not_covered" }) };
}
