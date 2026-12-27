"use client";

import Link from "next/link";
import { useActionState } from "react";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Button, Input, Label, StatusBanner } from "@/components/ui/primitives";
import { signUpAction, type ActionState } from "@/services/auth/actions";

const initialState: ActionState = { status: "idle" };

export function SignUpFormClient({
  googleSignInEnabled,
}: {
  googleSignInEnabled: boolean;
}) {
  const [state, formAction, pending] = useActionState(signUpAction, initialState);

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Create your space</h1>
      <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
        Your Daily Life Stack for money, rations, routines &amp; habits—manual-first with zero AI required.
      </p>

      <form action={formAction} className="mt-6 space-y-4">
        {state.status === "error" && state.message ? (
          <StatusBanner tone="error" message={state.message} />
        ) : null}
        {state.status === "success" && state.message ? (
          <StatusBanner tone="success" message={state.message} />
        ) : null}

        <div>
          <Label htmlFor="displayName">Display name</Label>
          <Input
            id="displayName"
            name="displayName"
            required
            minLength={2}
            placeholder="Aarav Sharma"
            autoComplete="name"
          />
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            required
            placeholder="you@example.com"
            autoComplete="email"
          />
        </div>
        <div>
          <Label htmlFor="password">Password (min 8 chars)</Label>
          <Input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
          />
        </div>

        <Button type="submit" disabled={pending} className="w-full" size="lg">
          {pending ? "Creating account..." : "Create Account"}
        </Button>
      </form>

      <GoogleSignInButton
        enabled={googleSignInEnabled}
        label="Continue with Google"
      />

      <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-extrabold text-[#111111] underline decoration-2 decoration-[#F4D738] underline-offset-2"
        >
          Log in
        </Link>
      </p>
      <p className="mt-2 text-center text-xs text-[var(--text-muted)]">
        Want a guided tour first?{" "}
        <Link
          href="/demo"
          className="font-bold text-[#111111] underline decoration-2 decoration-[#87CEEB] underline-offset-2"
        >
          Try Interactive Zoom Demo
        </Link>
      </p>
    </div>
  );
}
