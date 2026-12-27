"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { signOut as firebaseSignOut } from "firebase/auth";
import { NeoAvatar } from "@/components/ui/neo-artwork";
import {
  Button,
  EditorialCard,
  Input,
  Label,
  StatusBanner,
} from "@/components/ui/primitives";
import { getFirebaseClientAuth } from "@/lib/firebase/client";
import { clearOfflineWorkspaceData } from "@/lib/offline/sync-engine";
import {
  clearAllUserDataAction,
  deleteAccountAction,
  signOutAction,
  type ActionState,
} from "@/services/auth/actions";

const initialState: ActionState = { status: "idle" };

export function ProfileActionsClient({
  email,
  displayName,
  avatarUrl,
  memberSince,
}: {
  email: string;
  displayName: string;
  avatarUrl?: string | null;
  memberSince: string;
}) {
  const router = useRouter();
  const clearFormRef = useRef<HTMLFormElement>(null);
  const [clearState, clearFormAction, clearing] = useActionState(
    clearAllUserDataAction,
    initialState
  );
  const [deleteState, deleteFormAction, deleting] = useActionState(
    deleteAccountAction,
    initialState
  );
  const [signingOut, startSignOut] = useTransition();

  useEffect(() => {
    if (clearState.status !== "success") return;
    clearFormRef.current?.reset();
    void clearOfflineWorkspaceData().finally(() => {
      router.refresh();
    });
  }, [clearState, router]);

  function handleSignOut() {
    startSignOut(async () => {
      try {
        const auth = getFirebaseClientAuth();
        if (auth) {
          await firebaseSignOut(auth);
        }
      } catch {
        // Always proceed with server __session clearing even if client sign-out fails
      }
      await signOutAction();
    });
  }

  return (
    <div className="space-y-6">
      <EditorialCard>
        <div className="flex flex-wrap items-center gap-4">
          <NeoAvatar
            displayName={displayName}
            avatarUrl={avatarUrl}
            size="lg"
          />
          <div>
            <h2 className="text-lg font-semibold">Account Identity</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Profile details synced with your workspace authentication.
            </p>
          </div>
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3 text-sm">
          <div>
            <dt className="text-xs uppercase text-[var(--text-muted)]">Name</dt>
            <dd className="mt-1 font-medium">{displayName}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase text-[var(--text-muted)]">Email</dt>
            <dd className="mt-1 font-medium break-all">{email}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase text-[var(--text-muted)]">
              Joined
            </dt>
            <dd className="mt-1 font-medium">{memberSince}</dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-wrap gap-3">
          <a
            href="/api/export"
            download
            className="inline-flex min-h-[42px] items-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-5 text-sm font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58] brutal-press"
          >
            Export Full Data (JSON)
          </a>
          <Button
            type="button"
            variant="secondary"
            onClick={handleSignOut}
            disabled={signingOut}
          >
            {signingOut ? "Signing Out..." : "Sign Out"}
          </Button>
        </div>
      </EditorialCard>

      <EditorialCard className="bg-[#FFDB58] text-[#111111]">
        <h2 className="text-lg font-extrabold text-[#111111]">
          Clear All Saved Data
        </h2>
        <p className="mt-1 text-sm text-[#434343]">
          Permanently erases all saved wallets, budgets, transactions, grocery
          lists, meals, nutrition goals, tasks, routines, reminders, habits,
          goals, notifications, encrypted AI keys, conversation history, security
          audit logs, uploaded receipts, and local offline cache—while keeping
          your account signed in.
        </p>
        <form
          ref={clearFormRef}
          action={clearFormAction}
          className="mt-4 max-w-sm space-y-3"
        >
          {clearState.status === "error" && clearState.message ? (
            <StatusBanner tone="error" message={clearState.message} />
          ) : null}
          {clearState.status === "success" && clearState.message ? (
            <StatusBanner tone="success" message={clearState.message} />
          ) : null}
          <div>
            <Label htmlFor="clear-confirmation">Type CLEAR to confirm</Label>
            <Input
              id="clear-confirmation"
              name="confirmation"
              placeholder="CLEAR"
              required
            />
          </div>
          <Button type="submit" variant="lemon" disabled={clearing}>
            {clearing ? "Clearing All Data..." : "Clear All Saved Data"}
          </Button>
        </form>
      </EditorialCard>

      <EditorialCard className="bg-[#FFC0CB] text-[#111111]">
        <h2 className="text-lg font-extrabold text-[#111111]">
          Danger Zone — Delete Account
        </h2>
        <p className="mt-1 text-sm text-[#434343]">
          Permanently removes your account and cascades deletion across all
          budgets, transactions, grocery lists, tasks, and encrypted AI keys.
        </p>
        <form action={deleteFormAction} className="mt-4 max-w-sm space-y-3">
          {deleteState.status === "error" && deleteState.message ? (
            <StatusBanner tone="error" message={deleteState.message} />
          ) : null}
          <div>
            <Label htmlFor="confirmation">Type DELETE to confirm</Label>
            <Input
              id="confirmation"
              name="confirmation"
              placeholder="DELETE"
              required
            />
          </div>
          <Button type="submit" variant="danger" disabled={deleting}>
            {deleting ? "Deleting Account..." : "Permanently Delete Account"}
          </Button>
        </form>
      </EditorialCard>
    </div>
  );
}
