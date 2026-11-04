"use client";

import dynamic from "next/dynamic";
import type { Scenario } from "@/data/scenarios";
import type { Campaign, EmailDraft } from "@/lib/domain/schemas";
import type { Persona } from "@/data/personas";
import type { SubmissionRecord } from "@/lib/runtime/types";

/** The workspace is an interactive tool that restores state from localStorage, so it renders client-side only. */
const Workspace = dynamic(() => import("./review-workspace").then((m) => m.ReviewWorkspace), {
  ssr: false,
  loading: () => (
    <div className="space-y-4" aria-busy="true" aria-label="Loading review workspace">
      <div className="h-8 w-80 animate-pulse rounded bg-line" />
      <div className="grid grid-cols-5 gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-14 animate-pulse rounded-lg bg-line/70" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl bg-line/50" />
    </div>
  ),
});

export function ReviewLoader(props: {
  scenarios: Scenario[];
  llm: boolean;
  persona?: Persona;
  submission?: SubmissionRecord;
  study?: { sessionId: string; participantCode?: string; emailId: string; campaign: Campaign; draft: EmailDraft };
}) {
  return <Workspace key={props.submission?.id ?? props.study?.sessionId ?? "local-review"} {...props} />;
}
