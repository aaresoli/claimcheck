"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Campaign, EmailDraft } from "@/lib/domain/schemas";
import { tamperDemoAction } from "@/app/actions/registry";
import { initialState, STORAGE_KEY, type ReviewState } from "@/components/review/state";
import { Button } from "@/components/ui/button";

/** Load an approved email (its exact text and campaign) into the review workspace; the check re-runs on arrival. */
export function ReopenButton({ campaign, draft, reviewer, label = "Re-open in review" }: { campaign: Campaign; draft: EmailDraft; reviewer: string; label?: string }) {
  const router = useRouter();
  return (
    <Button
      size="sm"
      onClick={() => {
        const state: ReviewState = { ...initialState(campaign), draft, draftOrigin: "pasted", reviewer, step: 4, timer: { startedAt: Date.now(), stoppedAt: null } };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
          /* storage blocked: the review page starts fresh instead */
        }
        router.push("/review");
      }}
    >
      {label}
    </Button>
  );
}

/** Demo only: edit the oldest sealed audit record in place, so the chain check visibly fails. */
export function TamperButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await tamperDemoAction();
          router.refresh();
        })
      }
    >
      {pending ? "Editing…" : "Simulate tampering (demo)"}
    </Button>
  );
}
