"use server";

import { z } from "zod";
import { createStudy, openStudyTask, submitStudy } from "@/lib/eval/study-store";
import type { StudyMark } from "@/lib/eval/study";

const StartStudyInput = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Enter a short participant code")
    .max(40, "Participant code must be 40 characters or fewer"),
  consent: z.literal(true, {
    message: "Consent is required to start the study",
  }),
});

const StudyMarkSchema = z.object({
  part: z.enum(["subject", "preheader", "body"]),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
  text: z.string().optional(),
});

const SubmitStudyInput = z
  .object({
    sessionId: z.string().uuid("Invalid session ID"),
    emailId: z.string().min(1, "Email ID is required"),
    condition: z.enum(["manual", "tool"]),
    durationMs: z.number().optional(),
    // New submissions carry offset marks only; legacy string marks are still read from stored sessions.
    marks: z.array(StudyMarkSchema).max(50, "Too many marks"),
    note: z.string().max(2000, "Decision note too long"),
    usefulness: z.number().int().min(1).max(5).optional(),
  })
  .refine(
    (data) =>
      data.condition !== "tool" ||
      (data.usefulness !== undefined && data.usefulness >= 1 && data.usefulness <= 5),
    {
      message: "Rate usefulness from 1 to 5",
      path: ["usefulness"],
    },
  );

const OpenStudyTaskInput = z.object({
  sessionId: z.string().uuid("Invalid session ID"),
  emailId: z.string().min(1, "Email ID is required"),
});

export async function startStudyAction(codeOrInput: unknown, maybeConsent?: boolean) {
  // Support both (code, consent) and object input
  const raw =
    typeof codeOrInput === "string"
      ? { code: codeOrInput, consent: maybeConsent }
      : codeOrInput;
  const parsed = StartStudyInput.parse(raw);
  return (await createStudy(parsed.code)).id;
}

export async function openStudyTaskAction(input: unknown) {
  const parsed = OpenStudyTaskInput.parse(input);
  await openStudyTask(parsed.sessionId, parsed.emailId);
  return { ok: true };
}

export async function submitStudyAction(input: unknown) {
  const parsed = SubmitStudyInput.parse(input);
  const marks: StudyMark[] = parsed.marks;
  await submitStudy(
    parsed.sessionId,
    parsed.emailId,
    parsed.condition,
    parsed.durationMs ?? 0,
    marks,
    parsed.note,
    parsed.usefulness,
  );
  return { ok: true };
}
