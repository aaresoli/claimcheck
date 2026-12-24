import type { EmailDraft } from "./schemas";

/**
 * Largest email checked, in characters. An imported HTML email is measured once it is converted to text, since that text
 * is what gets checked. Its preheader may be longer than a typed one: it is often padded with invisible characters.
 */
export const MAX_BODY_CHARS = 20_000;
const MAX_SUBJECT_CHARS = 500;
const MAX_PREHEADER_CHARS = 2_000;

/** What is too long about an email, in a sentence for the person who wrote it, or null when it can be checked. */
export function emailTooLong(draft: EmailDraft): string | null {
  const limit = (what: string, text: string, max: number) =>
    text.length <= max ? null : `The email ${what} is limited to ${max.toLocaleString("en-US")} characters of text; this one is ${text.length.toLocaleString("en-US")}.`;
  return (
    limit("subject", draft.subject, MAX_SUBJECT_CHARS) ??
    limit("preheader", draft.preheader, MAX_PREHEADER_CHARS) ??
    limit("body", draft.body, MAX_BODY_CHARS)
  );
}
