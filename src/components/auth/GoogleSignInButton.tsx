"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  GoogleAuthProvider,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
} from "firebase/auth";
import { StatusBanner } from "@/components/ui/primitives";
import { getFirebaseClientAuth } from "@/lib/firebase/client";

function GoogleLogoSvg() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-[18px] w-[18px] shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function mapGoogleAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Google sign-in was cancelled.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using another sign-in method. Sign in with email and password first.";
    case "auth/unauthorized-domain":
      return "This domain is not authorized for Google Sign-In. Add it under Firebase Console Authorized domains.";
    case "auth/operation-not-allowed":
      return "Google Sign-In is not enabled in Firebase Console -> Authentication -> Sign-in method.";
    case "auth/network-request-failed":
      return "Network error while contacting Google. Please check your connection and retry.";
    default:
      return err instanceof Error && err.message
        ? err.message
        : "Could not complete Google Sign-In.";
  }
}

export function GoogleSignInButton({
  enabled,
  label = "Continue with Google",
}: {
  enabled: boolean;
  label?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function exchangeTokenAndRedirect(idToken: string) {
    const res = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      redirectTo?: string;
      error?: string;
    };
    if (!res.ok || !payload.redirectTo) {
      throw new Error(payload.error || "Could not create workspace session.");
    }
    router.replace(payload.redirectTo);
    router.refresh();
  }

  useEffect(() => {
    if (!enabled) return;
    const auth = getFirebaseClientAuth();
    if (!auth) return;

    let cancelled = false;
    void (async () => {
      try {
        const result = await getRedirectResult(auth);
        if (cancelled || !result?.user) return;
        setPending(true);
        const idToken = await result.user.getIdToken();
        if (cancelled) return;
        await exchangeTokenAndRedirect(idToken);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(mapGoogleAuthError(err));
          setPending(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  async function handleGoogleClick() {
    if (!enabled || pending) return;
    setErrorMsg(null);
    setPending(true);

    const auth = getFirebaseClientAuth();
    if (!auth) {
      setErrorMsg("Firebase client configuration is incomplete.");
      setPending(false);
      return;
    }

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });

    try {
      const credential = await signInWithPopup(auth, provider);
      const idToken = await credential.user.getIdToken();
      await exchangeTokenAndRedirect(idToken);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (
        code === "auth/popup-blocked" ||
        code === "auth/operation-not-supported-in-this-environment"
      ) {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirectErr) {
          setErrorMsg(mapGoogleAuthError(redirectErr));
          setPending(false);
          return;
        }
      }
      setErrorMsg(mapGoogleAuthError(err));
      setPending(false);
    }
  }

  return (
    <div>
      <div className="my-5 flex items-center gap-3">
        <span className="h-[2px] flex-1 bg-[#111111]/15" />
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
          or
        </span>
        <span className="h-[2px] flex-1 bg-[#111111]/15" />
      </div>

      {errorMsg ? (
        <div className="mb-3">
          <StatusBanner tone="error" message={errorMsg} />
        </div>
      ) : null}

      <button
        type="button"
        onClick={handleGoogleClick}
        disabled={!enabled || pending}
        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] px-5 text-sm font-bold text-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FDFD96] disabled:cursor-not-allowed disabled:opacity-55 brutal-press cursor-pointer transition-colors"
      >
        <GoogleLogoSvg />
        <span>{pending ? "Connecting to Google..." : label}</span>
      </button>

      {!enabled ? (
        <p className="mt-2 text-center text-xs text-[var(--text-muted)]">
          Google Sign-In is disabled when Firebase Auth is not active.
        </p>
      ) : null}
    </div>
  );
}
