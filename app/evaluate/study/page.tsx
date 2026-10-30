import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ButtonLink } from "@/components/ui/button";
import { StudyDecisionForm, StudyPrintButton, StudyStart } from "@/components/evaluate/study-form";
import { loadCorpus } from "@/lib/eval/corpus";
import { readStudy } from "@/lib/eval/study-store";
import { sourcePacket } from "@/lib/eval/study";
import { effectiveRegistry } from "@/lib/runtime/store";
import { assessSource } from "@/lib/scope/assess";

export const metadata: Metadata = { title: "Human study" };
export const dynamic = "force-dynamic";

export default async function StudyPage({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  const { session: id } = await searchParams;
  const session = id ? readStudy(id) : null;
  const task = session?.assignments[session.responses.length];
  const item = task ? loadCorpus(task.set).find((x) => x.email.id === task.emailId) : null;
  const packet = item && task?.condition === "manual" ? sourcePacket(item.email.campaign, effectiveRegistry().sources) : [];
  return <>
    <PageHeader eyebrow="Evaluation · human study" title="Manual review and ClaimCheck study" description="Eight distinct emails, counterbalanced by participant. Results are saved outside Reset demo." actions={<ButtonLink href="/evaluate" variant="secondary">Back to evaluation</ButtonLink>} />
    {!session ? <StudyStart /> : !task ? <div className="rounded-xl border border-line bg-paper p-6"><h2 className="text-lg font-semibold">Study complete</h2><p className="mt-2 text-sm text-muted">Thank you. Your responses are saved. Please take the separate brand blind test if you have not already.</p>{!session.blind && <ButtonLink href={`/evaluate/blind?session=${session.id}`} variant="secondary" className="mt-4">Brand blind test</ButtonLink>}</div> : !item ? <p role="alert">The assigned email could not be loaded.</p> : <div className="space-y-6">
      <p className="text-sm text-muted">Participant {session.participantCode} · email {task.order} of 8 · {task.condition === "manual" ? "Manual review" : "ClaimCheck review"}</p>
      {task.condition === "tool" ? <div className="rounded-xl border border-line bg-paper p-6"><h2 className="text-lg font-semibold">Review this email with ClaimCheck</h2><p className="mt-2 text-sm text-muted">Open the normal review workspace. Inspect the scope, run the check, then record the problems you agree with and rate usefulness there.</p><ButtonLink href={`/review?study=${session.id}&email=${task.emailId}`} className="mt-4">Open ClaimCheck review</ButtonLink></div> : <>
        <div className="flex justify-end print:hidden"><StudyPrintButton /></div>
        <section aria-labelledby="email-heading" className="rounded-xl border border-line bg-paper p-5"><h2 id="email-heading" className="text-lg font-semibold">Email to review</h2><p className="mt-3 text-sm"><strong>Subject:</strong> {item.email.email.subject}</p><p className="mt-2 text-sm"><strong>Preheader:</strong> {item.email.email.preheader}</p><div className="mt-3 whitespace-pre-wrap text-sm">{item.email.email.body}</div></section>
        <section aria-labelledby="packet-heading" className="break-before-page rounded-xl border border-line bg-paper p-5"><h2 id="packet-heading" className="text-lg font-semibold">Source packet</h2><p className="mt-2 text-sm">Brand {item.email.campaign.brandId} · Hotel {item.email.campaign.propertyId} · Region {item.email.campaign.region} · Send {item.email.campaign.sendDate} · Booking {item.email.campaign.bookingWindow.start} to {item.email.campaign.bookingWindow.end} · Stay {item.email.campaign.stayWindow.start} to {item.email.campaign.stayWindow.end}</p><p className="mt-2 text-xs text-muted">Spatially relevant registry records, including records that may be draft, retired, or outside a date window. Check each status, value and window yourself.</p>
          <div className="mt-4 space-y-3">{packet.map((source) => <article key={source.id} className="break-inside-avoid rounded border border-line p-3 text-sm"><h3 className="font-medium">{source.title} · {source.id}</h3><p>{source.claimType} · {source.status} · owner {source.ownerId} · {source.provenance.kind} record</p>{source.enterpriseCampaignId && <p>Enterprise campaign {source.enterpriseCampaignId} · hotel {assessSource(source, item.email.campaign).participating ? "opted in" : "not opted in"}</p>}<p>Published {source.publishWindow.start} to {source.publishWindow.end} · Booking {source.bookingWindow ? `${source.bookingWindow.start} to ${source.bookingWindow.end}` : "unrestricted"} · Stay {source.stayWindow ? `${source.stayWindow.start} to ${source.stayWindow.end}` : "unrestricted"}</p><pre className="mt-1 whitespace-pre-wrap text-xs">{JSON.stringify(source.value, null, 2)}</pre>{source.notes && <p className="mt-1 text-xs">Note: {source.notes}</p>}</article>)}</div>
        </section>
        <div className="print:hidden"><StudyDecisionForm sessionId={session.id} emailId={task.emailId} condition="manual" /></div>
      </>}
    </div>}
  </>;
}
