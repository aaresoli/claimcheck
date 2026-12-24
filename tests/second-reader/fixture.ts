import type { EmailDraft, SecondReaderReport, SecondReading } from "@/lib/domain/schemas";
import { factCatalog } from "@/lib/link/catalog";
import type { ReaderInput } from "@/lib/second-reader/prompt";
import { readerInput } from "@/lib/second-reader/records";
import { innCampaign, linkRegistry } from "../link/fixture";

/** An invented email for the invented Lantern Quay Inn (tests/link/fixture.ts), for the second-reader tests. */
export const quayDraft: EmailDraft = {
  subject: "A long weekend on the quay",
  preheader: "Three nights, one easy garage",
  body: [
    "The Loft is $167 per night in late November.",
    "Loaner bicycles are free for guests from 6 am.",
    "The quayside jazz trio plays every evening.",
    "Stay three nights and the garage is on us.",
    "Come and slow down for a while.",
  ].join("\n\n"),
};

/** The catalog key of a record, by source and (for a fact sheet) path. */
export function keyOf(sourceId: string, path?: string): string {
  const e = factCatalog(innCampaign, linkRegistry).find((x) => x.sourceId === sourceId && (!path || x.path === path));
  if (!e) throw new Error(`no catalog entry for ${sourceId} ${path ?? ""}`);
  return e.key;
}

/** A located report on a piece of the draft's body. */
export function report(text: string, over: Partial<SecondReaderReport> = {}, draft: EmailDraft = quayDraft): SecondReaderReport {
  const part = over.part ?? "body";
  const start = draft[part].indexOf(text);
  if (start < 0) throw new Error(`not in the draft: ${text}`);
  return { part, start, end: start + text.length, text, sentence: text, problem: "contradicts", records: [], ...over };
}

export const reading = (reports: SecondReaderReport[], over: Partial<SecondReading> = {}): SecondReading => ({ model: "test-model", reports, unusable: 0, dismissals: [], ...over });

/** Invented records only (the inn and its sister hotel), numbered from 1: what the golden prompts are made of. */
const invented = (sourceId: string | undefined) => !!sourceId && /-(LQI|EXS)(-|$)/.test(sourceId);

export function goldenCatalog() {
  return factCatalog(innCampaign, linkRegistry)
    .filter((e) => invented(e.sourceId))
    .map((e, i) => ({ ...e, key: `F${i + 1}` }));
}

export function goldenInput(): ReaderInput {
  const input = readerInput(quayDraft, innCampaign, linkRegistry);
  return { ...input, records: input.records.filter((r) => invented(r.sourceId)).map((r, i) => ({ ...r, key: `F${i + 1}` })) };
}

export const goldenStatements = [
  { part: "body" as const, text: "Loaner bicycles are free", sentence: "Loaner bicycles are free for guests from 6 am." },
  { part: "body" as const, text: "$167 per night", sentence: "The Loft is $167 per night in late November." },
];
