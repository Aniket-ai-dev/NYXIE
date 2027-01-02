"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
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
import { apiMutate } from "@/lib/client/api";
import { getFirebaseClientAuth } from "@/lib/firebase/client";
import { clearOfflineWorkspaceData } from "@/lib/offline/sync-engine";
import {
  clearAllUserDataAction,
  signOutAction,
  type ActionState,
} from "@/services/auth/actions";

const initialState: ActionState = { status: "idle" };

async function safeClearAllUserDataAction(
  prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  try {
    return await clearAllUserDataAction(prevState, formData);
  } catch {
    return {
      status: "error",
      message:
        "Unable to clear saved data right now. Check your connection and retry.",
    };
  }
}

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
    safeClearAllUserDataAction,
    initialState
  );
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteState, setDeleteState] = useState<ActionState>(initialState);
  const [signingOut, startSignOut] = useTransition();
  const [backupStatus, setBackupStatus] = useState<{
    lastExportGeneratedAt: string | null;
    downloadInitiatedAt: string | null;
  }>({ lastExportGeneratedAt: null, downloadInitiatedAt: null });

  async function handleExportDownload() {
    const initiatedAt = new Date().toISOString();
    setBackupStatus((prev) => ({
      ...prev,
      downloadInitiatedAt: initiatedAt,
    }));
    try {
      const res = await fetch("/api/export", { cache: "no-store" });
      if (!res.ok) return;
      const blob = await res.blob();
      const generatedAt = new Date().toISOString();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `nyxie-export-${generatedAt.slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupStatus({
        lastExportGeneratedAt: generatedAt,
        downloadInitiatedAt: initiatedAt,
      });
    } catch {
      // Browser could not complete export generation; leave generated timestamp unset
    }
  }

  useEffect(() => {
    if (clearState.status !== "success") return;
    clearFormRef.current?.reset();
    void clearOfflineWorkspaceData().finally(() => {
      router.refresh();
    });
  }, [clearState, router]);

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    if (deleting) return;
    setDeleteState(initialState);
    if (deleteConfirm.trim() !== "DELETE") {
      setDeleteState({
        status: "error",
        message: 'Type "DELETE" exactly to confirm permanent account removal.',
      });
      return;
    }

    setDeleting(true);
    try {
      const res = await apiMutate<{ deleted?: boolean; message?: string }>(
        "/api/auth/account",
        {
          method: "DELETE",
          body: { confirmation: deleteConfirm.trim() },
        }
      );
      if (!res.ok || !res.data?.deleted) {
        setDeleteState({
          status: "error",
          message:
            res.error ??
            "Unable to delete your account right now. Check your connection and retry — no deletion has been confirmed.",
        });
        return;
      }

      // Server confirmed deletion; scrub browser caches cleanly before navigating home.
      try {
        await clearOfflineWorkspaceData();
      } catch {
        // Non-fatal browser cache cleanup failure
      }
      setDeleteState({
        status: "success",
        message: res.data.message ?? "Your account has been permanently deleted.",
      });
      window.location.assign("/");
    } finally {
      setDeleting(false);
    }
  }

  function handleSignOut() {
    startSignOut(async () => {
      // Always scrub local private browser caches and session markers first,
      // even when offline or if remote sign-out fails (FIX-002 / FIX-026 / Mandatory D).
      try {
        await clearOfflineWorkspaceData();
      } catch {
        // Non-fatal; proceed to clear auth session
      }
      try {
        const auth = getFirebaseClientAuth();
        if (auth) {
          await firebaseSignOut(auth);
        }
      } catch {
        // Always proceed with server __session clearing even if client sign-out fails
      }
      try {
        await signOutAction();
      } catch (err) {
        // Re-throw Next.js redirect control flow errors
        if (
          err &&
          typeof err === "object" &&
          "digest" in err &&
          String((err as { digest?: unknown }).digest).startsWith("NEXT_REDIRECT")
        ) {
          throw err;
        }
        try {
          await fetch("/api/auth/session", { method: "DELETE" });
        } catch {
          // Offline fallback: local state is already scrubbed
        }
        router.replace("/login");
        router.refresh();
      }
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

        <div className="mt-6 rounded-2xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] p-4 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold">Backup & Data Portability</h3>
            <span className="rounded-full border border-[#111111] bg-[#FDFD96] px-2.5 py-0.5 text-[10px] font-bold text-[#111111]">
              Export-Only · Restore Not Verified
            </span>
          </div>
          <dl className="grid gap-2 sm:grid-cols-3 text-[11px]">
            <div>
              <dt className="text-[var(--text-muted)] font-semibold">Last export generated</dt>
              <dd className="font-bold tabular-nums">
                {backupStatus.lastExportGeneratedAt
                  ? backupStatus.lastExportGeneratedAt.slice(0, 19).replace("T", " ") + " UTC"
                  : "Not generated this session"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)] font-semibold">Download initiated</dt>
              <dd className="font-bold tabular-nums">
                {backupStatus.downloadInitiatedAt
                  ? backupStatus.downloadInitiatedAt.slice(0, 19).replace("T", " ") + " UTC"
                  : "Not initiated"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)] font-semibold">Restore verified</dt>
              <dd className="font-bold">Not verified (manual JSON archive)</dd>
            </div>
          </dl>
          <p className="text-[11px] text-[var(--text-secondary)]">
            <strong>Sensitive-data notice:</strong> Exported JSON contains your
            personal finance, task, habit, nutrition, daily, and review records
            (encrypted BYOK keys are excluded). Store it safely; downloading an
            export does not confirm restore integrity.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={handleExportDownload}
              className="inline-flex min-h-[42px] items-center rounded-xl border-2 border-[#111111] bg-[#F4D738] px-5 text-sm font-extrabold text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#FFDB58] brutal-press cursor-pointer"
            >
              Export Full Data (JSON)
            </button>
            <Button
              type="button"
              variant="secondary"
              onClick={handleSignOut}
              disabled={signingOut}
            >
              {signingOut ? "Signing Out..." : "Sign Out"}
            </Button>
          </div>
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
        <form onSubmit={handleDeleteAccount} className="mt-4 max-w-sm space-y-3">
          {deleteState.status === "error" && deleteState.message ? (
            <StatusBanner tone="error" message={deleteState.message} />
          ) : null}
          {deleteState.status === "success" && deleteState.message ? (
            <StatusBanner tone="success" message={deleteState.message} />
          ) : null}
          <div>
            <Label htmlFor="confirmation">Type DELETE to confirm</Label>
            <Input
              id="confirmation"
              name="confirmation"
              placeholder="DELETE"
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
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
