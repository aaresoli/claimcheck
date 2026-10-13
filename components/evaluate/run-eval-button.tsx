"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { runEvalAction } from "@/app/actions/eval";
import { Button } from "@/components/ui/button";

export function RunEvalButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      {note && <span className="text-xs text-muted">{note}</span>}
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await runEvalAction();
            setNote(r.overridesIgnored ? "Ran against the committed registry (demo overrides ignored)." : null);
            router.refresh();
          })
        }
      >
        {pending ? "Running 38 emails…" : "Run evaluation"}
      </Button>
    </span>
  );
}
