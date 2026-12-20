"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import type { FormState } from "@/lib/actions";
import { seedPlatformAction } from "@/lib/ops-actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-[9px] border border-line-warm px-3 py-1.5 text-[12px] font-semibold text-ink transition-colors hover:border-ember hover:text-ember disabled:opacity-50"
    >
      {pending ? "Seeding…" : "Seed platform content"}
    </button>
  );
}

/**
 * Runs the backend seed on demand.
 *
 * The console decides nothing here: it posts, the backend creates whatever is
 * missing, and the count it returns is what gets shown. Safe to press twice.
 */
export function SeedButton() {
  const [state, action] = useActionState<FormState, FormData>(seedPlatformAction, {});

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={action}>
        <Submit />
      </form>
      {state.error ? (
        <span className="text-[11px] font-semibold text-ember">{state.error}</span>
      ) : null}
      {state.message ? (
        <span className="text-[11px] text-ink-soft">{state.message}</span>
      ) : null}
    </div>
  );
}
