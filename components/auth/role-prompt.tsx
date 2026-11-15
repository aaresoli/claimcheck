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
    <div className={className ?? "rounded-lg bg-canvas px-4 py-3 text-sm ring-1 ring-line ring-inset"}>
      <p className="mb-2.5 leading-6 text-ink">{message}</p>
      {suggestPersonaId && (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          // A long persona name wraps instead of running out of a narrow panel.
          className="max-w-full py-1.5 whitespace-normal"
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
