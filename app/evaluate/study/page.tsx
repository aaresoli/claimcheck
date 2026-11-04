import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ButtonLink } from "@/components/ui/button";
import { ManualStudyTaskView, StudyStart } from "@/components/evaluate/study-form";
import { loadCorpus } from "@/lib/eval/corpus";
import { openStudyTask, readStudy } from "@/lib/eval/study-store";
import { sourcePacket } from "@/lib/eval/study";
import { effectiveRegistry } from "@/lib/runtime/store";

export const metadata: Metadata = { title: "Human study" };
export const dynamic = "force-dynamic";

export default async function StudyPage({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  const { session: id } = await searchParams;
  const session = id ? readStudy(id) : null;
  const task = session?.assignments[session.responses.length];
  const item = task ? loadCorpus(task.set).find((x) => x.email.id === task.emailId) : null;
  if (session && task) {
    await openStudyTask(session.id, task.emailId);
  }
  const packet = item && task?.condition === "manual" ? sourcePacket(item.email.campaign, effectiveRegistry().sources) : [];
  return <>
    <PageHeader eyebrow="Evaluation · human study" title="Manual review and ClaimCheck study" description="Eight distinct emails, counterbalanced by participant. Results are saved outside Reset demo." actions={<ButtonLink href="/evaluate" variant="secondary">Back to evaluation</ButtonLink>} />
    {!session ? (
      <div className="mx-auto max-w-5xl grid gap-8 lg:grid-cols-[1fr_360px]">
        <div>
          <StudyStart />
        </div>
        <aside className="rounded-xl border border-line bg-paper p-5 space-y-4 text-sm text-ink-soft">
          <h2 className="text-base font-semibold text-ink">Study outline & protocol</h2>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">1 · Objective</p>
            <p className="font-medium text-ink">Review speed & accuracy</p>
            <p className="text-xs leading-5">Measure review duration, error catch rate, and reviewer experience with and without automated temporal authority checks.</p>
          </div>
          <div className="space-y-1.5 border-t border-line pt-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">2 · Counterbalanced design</p>
            <ul className="list-disc pl-4 text-xs space-y-1 leading-5">
              <li><strong>8 emails total</strong> assigned in balanced order.</li>
              <li><strong>4 manual reviews:</strong> check drafts against an authority source packet.</li>
              <li><strong>4 ClaimCheck reviews:</strong> use automated verification, flags, and cards.</li>
              <li>Optional brand blind test to evaluate tone fidelity.</li>
            </ul>
          </div>
          <div className="space-y-1.5 border-t border-line pt-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">3 · Privacy & timing</p>
            <p className="text-xs leading-5">Takes ~15–20 minutes. Responses are saved under your participant code and persist across demo resets.</p>
          </div>
        </aside>
      </div>
    ) : !task ? (
      <div className="rounded-xl border border-line bg-paper p-6">
        <h2 className="text-lg font-semibold">Study complete</h2>
        <p className="mt-2 text-sm text-muted">Thank you. Your responses are saved. Please take the separate brand blind test if you have not already.</p>
        {!session.blind && <ButtonLink href={`/evaluate/blind?session=${session.id}`} variant="secondary" className="mt-4">Brand blind test</ButtonLink>}
      </div>
    ) : !item ? (
      <p role="alert">The assigned email could not be loaded.</p>
    ) : (
      <div className="space-y-6">
        <p className="text-sm text-muted">Participant {session.participantCode} · email {task.order} of 8 · {task.condition === "manual" ? "Manual review" : "ClaimCheck review"}</p>
        {task.condition === "tool" ? (
          <div className="rounded-xl border border-line bg-paper p-6">
            <h2 className="text-lg font-semibold">Review this email with ClaimCheck</h2>
            <p className="mt-2 text-sm text-muted">Open the normal review workspace. Inspect the scope, run the check, then record the problems you agree with and rate usefulness there.</p>
            <ButtonLink href={`/review?study=${session.id}&email=${task.emailId}`} className="mt-4">Open ClaimCheck review</ButtonLink>
          </div>
        ) : (
          <ManualStudyTaskView
            sessionId={session.id}
            emailId={task.emailId}
            participantCode={session.participantCode}
            draft={item.email.email}
            campaign={item.email.campaign}
            packet={packet}
          />
        )}
      </div>
    )}
  </>;
}
