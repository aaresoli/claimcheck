"use client";

import { STORAGE_KEY } from "@/components/review/state";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { resetDemoAction } from "@/app/actions/registry";
import { Button } from "@/components/ui/button";

/** Clears runtime state (overrides, tickets, approvals, sessions, ratings, eval runs) and the saved review. */
export function ResetDemo({ size = "sm" }: { size?: "sm" | "md" } = {}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  if (!confirming)
    return (
      <Button variant="secondary" size={size} onClick={() => setConfirming(true)}>
        Reset demo
      </Button>
    );
  return (
    <span className="inline-flex items-center gap-2 rounded-md bg-escalate-soft px-2 py-1 text-xs text-escalate ring-1 ring-escalate-line">
      Clear all tickets, overrides, approvals and ratings?
      <Button
        size="sm"
        variant="danger"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await resetDemoAction();
            try {
              localStorage.removeItem(STORAGE_KEY);
            } catch {
              /* ignore */
            }
            setConfirming(false);
            router.refresh();
          })
        }
      >
        {pending ? "Resetting…" : "Yes, reset"}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
        Cancel
      </Button>
    </span>
  );
}
