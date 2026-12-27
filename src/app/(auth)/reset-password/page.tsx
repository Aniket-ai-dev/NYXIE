"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, Input, Label, StatusBanner } from "@/components/ui/primitives";
import { resetPasswordAction, type ActionState } from "@/services/auth/actions";

const initialState: ActionState = { status: "idle" };

export default function ResetPasswordPage() {
  const [state, formAction, pending] = useActionState(
    resetPasswordAction,
    initialState
  );

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Reset password</h1>
      <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
        Enter your account email to receive a password recovery link.
      </p>

      <form action={formAction} className="mt-6 space-y-4">
        {state.status === "error" && state.message ? (
          <StatusBanner tone="error" message={state.message} />
        ) : null}
        {state.status === "success" && state.message ? (
          <StatusBanner tone="success" message={state.message} />
        ) : null}

        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            required
            placeholder="you@example.com"
          />
        </div>

        <Button type="submit" disabled={pending} className="w-full" size="lg">
          {pending ? "Sending reset link..." : "Send Reset Link"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
        Remembered it?{" "}
        <Link
          href="/login"
          className="font-extrabold text-[#111111] underline decoration-2 decoration-[#F4D738] underline-offset-2"
        >
          Back to login
        </Link>
      </p>
    </div>
  );
}
