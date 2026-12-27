"use client";

import Link from "next/link";
import { useActionState } from "react";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Button, Input, Label, StatusBanner } from "@/components/ui/primitives";
import { signInAction, type ActionState } from "@/services/auth/actions";

const initialState: ActionState = { status: "idle" };

export function LoginFormClient({
  googleSignInEnabled,
}: {
  googleSignInEnabled: boolean;
}) {
  const [state, formAction, pending] = useActionState(signInAction, initialState);

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
      <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
        Sign in to your NYXIE Daily Life Stack.
      </p>

      <form action={formAction} className="mt-6 space-y-4">
        {state.status === "error" && state.message ? (
          <StatusBanner tone="error" message={state.message} />
        ) : null}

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
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link
              href="/reset-password"
              className="text-xs font-extrabold text-[#111111] underline decoration-2 decoration-[#F4D738] underline-offset-2 mb-1.5"
            >
              Forgot password?
            </Link>
          </div>
          <Input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
          />
        </div>

        <Button type="submit" disabled={pending} className="w-full" size="lg">
          {pending ? "Signing in..." : "Sign In"}
        </Button>
      </form>

      <GoogleSignInButton
        enabled={googleSignInEnabled}
        label="Continue with Google"
      />

      <p className="mt-6 text-center text-sm text-[var(--text-secondary)]">
        New here?{" "}
        <Link
          href="/signup"
          className="font-extrabold text-[#111111] underline decoration-2 decoration-[#F4D738] underline-offset-2"
        >
          Create an account
        </Link>
      </p>
      <p className="mt-2 text-center text-xs text-[var(--text-muted)]">
        Want to see how it works first?{" "}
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
