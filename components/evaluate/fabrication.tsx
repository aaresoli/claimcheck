"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { runFabricationAction } from "@/app/actions/eval";
import { Button } from "@/components/ui/button";

/** Runs the fabrication stress test (LLM mode only; drafts computed from the plan). */
export function RunFabricationButton({ count }: { count: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await runFabricationAction();
            setNote(r.ok ? "Saved to eval-results/fabrication.json." : r.error);
            router.refresh();
          })
        }
      >
        {pending ? `Drafting ${count} emails…` : "Run the fabrication stress test"}
      </Button>
      {note && (
        <span className="text-xs text-ink-soft" role="status">
          {note}
        </span>
      )}
    </span>
  );
}
