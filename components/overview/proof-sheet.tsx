import { VerdictChip } from "@/components/verdict";
import type { SampleProof } from "./sample-proof";

const mark = {
  PASS: "decoration-pass",
  CLARIFY: "decoration-clarify",
  ESCALATE: "decoration-escalate",
};

/** An editorial proof: the checked text and the registry notes that decided the marks. */
export function ProofSheet({ proof }: { proof: SampleProof }) {
  return (
    <figure className="min-w-0">
      <div className="border border-line bg-paper shadow-md">
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-line px-4 py-3 font-label text-[11px] text-muted">
          <span>Checked email · {proof.propertyName}</span><span>Send {proof.sendDate}</span>
        </div>
        <div className="grid min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)]">
          <div className="min-w-0 px-4 py-4 sm:px-5">
            <p className="font-label text-[11px] text-muted">Subject</p>
            <p className="mt-1 font-heading text-sm text-ink">{proof.subject}</p>
            <div className="mt-4 space-y-2.5 border-t border-line pt-3 text-xs leading-[1.65] text-ink-soft">
              {proof.paragraphs.map((paragraph, i) => (
                <p key={i}>{paragraph.map((run, j) => run.note ? (
                  <span key={j} className={`underline decoration-2 underline-offset-[3px] ${mark[run.note.verdict]}`}>
                    {run.text}<sup className="ml-0.5 font-label text-[10px] text-ink">{run.note.n}</sup>
                  </span>
                ) : <span key={j}>{run.text}</span>)}</p>
              ))}
            </div>
          </div>
          <ol className="min-w-0 divide-y divide-line border-t border-line bg-canvas/60 lg:border-t-0 lg:border-l">
            {proof.notes.map((note) => (
              <li key={note.n} className="px-4 py-2.5">
                <div className="flex items-center gap-2"><span className="font-label text-xs text-muted">{note.n}</span><VerdictChip verdict={note.verdict} size="sm" /><span className="min-w-0 truncate font-label text-[11px] text-muted">{note.typeLabel}</span></div>
                <p className="mt-1 text-[11px] leading-4 text-ink-soft">{note.reason ?? note.claimText}</p>
                <p className="mt-1 text-[11px] leading-4 text-ink-soft"><span className="font-label text-muted">Source</span> {note.sourceTitle ?? "No source found"}</p>
                <p className="text-[11px] leading-4 text-ink-soft"><span className="font-label text-muted">Owner</span> {note.ownerRole}</p>
                {note.windows.length > 0 && <p className="text-[11px] leading-4 text-muted">{note.windows.map((w) => `${w.label} ${w.value}`).join(" · ")}</p>}
              </li>
            ))}
          </ol>
        </div>
      </div>
      <figcaption className="mt-2 font-label text-xs text-muted">A check of this sample email against the sample registry.</figcaption>
    </figure>
  );
}
