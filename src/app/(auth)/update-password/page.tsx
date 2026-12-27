"use client";

import { useActionState } from "react";
import { Button, Input, Label, StatusBanner } from "@/components/ui/primitives";
import { updatePasswordAction, type ActionState } from "@/services/auth/actions";

const initialState: ActionState = { status: "idle" };

export default function UpdatePasswordPage() {
  const [state, formAction, pending] = useActionState(
    updatePasswordAction,
    initialState
  );

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
      <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
        Update your password with at least 8 characters.
      </p>

      <form action={formAction} className="mt-6 space-y-4">
        {state.status === "error" && state.message ? (
          <StatusBanner tone="error" message={state.message} />
        ) : null}

        <div>
          <Label htmlFor="password">New password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
          />
        </div>
        <div>
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
          />
        </div>

        <Button type="submit" disabled={pending} className="w-full" size="lg">
          {pending ? "Updating..." : "Update Password"}
        </Button>
      </form>
    </div>
  );
}
