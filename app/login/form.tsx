"use client";

import { useActionState } from "react";
import { loginAction, type LoginActionResult } from "@/app/actions/access";

export function LoginForm({ nextPath }: { nextPath: string }) {
  const [state, formAction, isPending] = useActionState<LoginActionResult, FormData>(
    loginAction,
    {},
  );

  return (
    <form action={formAction} className="mt-6 space-y-4">
      <input type="hidden" name="next" value={nextPath} />
      <div>
        <label htmlFor="access-code" className="font-label block text-xs text-muted">
          Access code
        </label>
        <input
          id="access-code"
          name="code"
          type="password"
          required
          autoFocus
          autoComplete="current-password"
          className="mt-1 block w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          placeholder="Enter access code"
        />
      </div>

      {state?.error && (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-md border border-escalate-line bg-escalate-soft p-3 text-sm text-escalate"
        >
          {state.error}
        </div>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-md bg-accent px-4 py-2 text-sm font-medium text-paper hover:bg-ink disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {isPending ? "Verifying..." : "Sign in"}
      </button>
    </form>
  );
}
