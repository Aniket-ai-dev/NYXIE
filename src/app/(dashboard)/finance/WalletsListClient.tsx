"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  Input,
  Label,
  Select,
  StatusBanner,
} from "@/components/ui/primitives";
import { apiMutate } from "@/lib/client/api";
import { formatMinorCurrency } from "@/lib/money";
import type { WalletRow, WalletType } from "@/modules/finance/types";

export function WalletsListClient({ wallets }: { wallets: WalletRow[] }) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState<WalletType>("bank");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function startEdit(w: WalletRow) {
    setError(null);
    setEditingId(w.id);
    setEditName(w.name);
    setEditType(w.type);
  }

  async function handleSave(walletId: string) {
    if (!editName.trim()) {
      setError("Wallet name is required.");
      return;
    }
    setBusyId(walletId);
    setError(null);
    try {
      const res = await apiMutate(`/api/finance/wallets/${walletId}`, {
        method: "PATCH",
        body: { name: editName.trim(), type: editType },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not update wallet.");
        return;
      }
      setEditingId(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleArchive(walletId: string) {
    setBusyId(walletId);
    setError(null);
    try {
      const res = await apiMutate(`/api/finance/wallets/${walletId}`, {
        method: "PATCH",
        body: { is_archived: true },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not archive wallet.");
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(walletId: string) {
    setBusyId(walletId);
    setError(null);
    try {
      const res = await apiMutate(`/api/finance/wallets/${walletId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setError(res.error ?? "Could not delete wallet.");
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  if (!wallets.length) {
    return (
      <p className="text-sm text-[var(--text-secondary)]">
        Add your first bank, UPI, or cash wallet below.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {error ? <StatusBanner tone="error" message={error} /> : null}
      <ul className="space-y-2.5">
        {wallets.map((w) => {
          const isEditing = editingId === w.id;
          const busy = busyId === w.id;
          return (
            <li
              key={w.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-cream)]/65 px-4 py-3 text-sm space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{w.name}</p>
                  <p className="text-xs uppercase text-[var(--text-muted)]">
                    {w.type} · {w.currency}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold tabular-nums mr-1">
                    {formatMinorCurrency(w.current_balance_minor, w.currency)}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => (isEditing ? setEditingId(null) : startEdit(w))}
                  >
                    {isEditing ? "Cancel" : "Edit"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => handleArchive(w.id)}
                  >
                    Archive
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => handleDelete(w.id)}
                  >
                    Delete
                  </Button>
                </div>
              </div>

              {isEditing ? (
                <div className="flex flex-wrap items-end gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                  <div className="flex-1 min-w-[140px]">
                    <Label htmlFor={`edit-wallet-name-${w.id}`}>Name</Label>
                    <Input
                      id={`edit-wallet-name-${w.id}`}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </div>
                  <div className="w-32">
                    <Label htmlFor={`edit-wallet-type-${w.id}`}>Type</Label>
                    <Select
                      id={`edit-wallet-type-${w.id}`}
                      value={editType}
                      onChange={(e) => setEditType(e.target.value as WalletType)}
                    >
                      <option value="bank">Bank</option>
                      <option value="upi">UPI</option>
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                      <option value="savings">Savings</option>
                      <option value="other">Other</option>
                    </Select>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => handleSave(w.id)}
                  >
                    {busy ? "Saving..." : "Save"}
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
