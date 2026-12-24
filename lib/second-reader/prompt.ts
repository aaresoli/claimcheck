import type { EmailPart } from "@/lib/domain/schemas";
import type { ChatMessage } from "@/lib/llm/vllm";

/**
 * What the second reader is asked, word for word as it was scored (the evaluation's own format file). The parity test
 * (tests/second-reader/parity.test.ts) holds this text, and the records around it, to what that file produces: a change
 * here means the published scores no longer describe the app.
 */
export const SECOND_READER_SYSTEM_PROMPT = `You check hotel marketing emails before they are sent. You get the campaign (hotel, region, send date, booking window, stay window, audience), the approved records, each with a key such as F12, its status and its dates, and the email split into numbered sentences. Find every statement in the email that must not go out as written.

Problem types:
- "contradicts": a valid record for this hotel says something different: another price, percentage, time, day, count, distance, date, term or condition; free versus charged; offered versus not offered; or an exception at this hotel replaces the benefit; or two valid records disagree with each other on the value.
- "not_valid": the matching record is a draft or retired, or its advertising, booking or stay dates do not cover the campaign's dates, or this hotel has not joined the campaign.
- "wrong_scope": the matching record belongs to another hotel, brand or region, or the benefit is only for members or a higher member level and neither the sentence nor the audience says so.
- "no_record": a specific, checkable fact that no record mentions (a feature, service, distance, award, partner, link, price).
- "rule": it breaks a house rule listed in the records, such as an unproven "best" or guarantee, invented scarcity, a price without the mandatory fee total, or an unapproved link.

Do not report: greetings, mood, opinions and calls to action with no checkable fact; the footer; statements that are correct in other words ("half past six" for 6:30 pm, "a fifth off" for 20%); correct sums (rate plus fee, several nights); or a statement limited to a period or member level in which it is true. Record dates include their first and last day. Judge each statement by what the whole sentence says. Report each wrong statement once, quoting the shortest exact piece of the sentence that is wrong. If nothing is wrong, return an empty list.`;

/** One record as the model reads it. */
export interface ReaderRecord {
  key: string;
  /** In scope for this hotel (its own, its brand's or the whole group's); false for other hotels, brands and regions. */
  here: boolean;
  text: string;
  /** The registry source behind it; absent for a house rule. */
  sourceId?: string;
}

export interface ReaderSentence {
  /** 1-based across subject, preheader and body. */
  n: number;
  part: EmailPart;
  text: string;
  start: number;
  end: number;
}

/** Everything the model is told about one email. */
export interface ReaderInput {
  context: { hotel: string; brand: string; region: string; send: string; book: [string, string]; stay: [string, string]; audience: string };
  records: ReaderRecord[];
  sentences: ReaderSentence[];
}

const REPLY = 'Reply with JSON only: {"problems": [{"n": 4, "quote": "exact words", "problem": "contradicts", "keys": ["F12"]}]}';

export function secondReaderMessages({ context: c, records, sentences }: ReaderInput): ChatMessage[] {
  const list = (here: boolean) => records.filter((r) => r.here === here).map((r) => `${r.key}. ${r.text}`).join("\n") || "(none)";
  const lines: string[] = [];
  let part: EmailPart | null = null;
  for (const s of sentences) {
    if (s.part !== part) lines.push(`${s.part.toUpperCase()}:`);
    part = s.part;
    lines.push(`${s.n}. ${s.text}`);
  }
  const user =
    `Campaign: ${c.hotel} (${c.brand}), region ${c.region}. Send date ${c.send}. Booking window ${c.book[0]} to ${c.book[1]}. Stay window ${c.stay[0]} to ${c.stay[1]}. Audience: ${c.audience}.\n\n` +
    `Records for this hotel, its brand and the whole group:\n${list(true)}\n\nRecords for other hotels, brands or regions:\n${list(false)}\n\nEmail:\n${lines.join("\n")}\n\n${REPLY}`;
  return [
    { role: "system", content: SECOND_READER_SYSTEM_PROMPT },
    { role: "user", content: user },
  ];
}
