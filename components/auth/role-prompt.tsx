"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { findPersona } from "@/data/personas";
import { switchPersonaAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";

export function RolePrompt({
  message,
  suggestPersonaId,
  suggestLabel,
  className,
}: {
  message: string;
  suggestPersonaId?: string;
  suggestLabel?: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const label = suggestLabel ?? (suggestPersonaId ? findPersona(suggestPersonaId)?.label : undefined);

  return (
    <div className={className ?? "rounded-md border-l-2 border-accent bg-canvas p-3 text-xs"}>
      <p className="text-ink-soft mb-2">{message}</p>
      {suggestPersonaId && (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => {
            startTransition(async () => {
              await switchPersonaAction(suggestPersonaId);
              router.refresh();
            });
          }}
        >
          {pending ? "Switching…" : `Act as ${label ?? "required role"}`}
        </Button>
      )}
    </div>
  );
}
