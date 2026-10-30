"use server";

import { createStudy, submitStudy } from "@/lib/eval/study-store";
import type { Condition } from "@/lib/eval/study";

export async function startStudyAction(code: string, consent: boolean) {
  if (!consent) throw new Error("Consent is required to start the study");
  if (!code.trim() || code.length > 40) throw new Error("Enter a short participant code");
  return (await createStudy(code)).id;
}

export async function submitStudyAction(input: { sessionId: string; emailId: string; condition: Condition; durationMs: number; marks: string[]; note: string; usefulness?: number }) {
  await submitStudy(input.sessionId, input.emailId, input.condition, input.durationMs, input.marks, input.note, input.usefulness);
  return { ok: true };
}
