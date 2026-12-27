"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/primitives";

export function DeleteShoppingListButton({
  listId,
  listTitle,
  redirectTo,
}: {
  listId: string;
  listTitle: string;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirmDelete() {
    setError(null);
    setDeleting(true);
    try {
      const res = await fetch(`/api/ration/lists/${listId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? "Failed to delete shopping list.");
      }
      setConfirming(false);
      if (redirectTo) {
        router.push(redirectTo);
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete list.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      {!confirming ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Delete ${listTitle}`}
          onClick={() => setConfirming(true)}
          className="text-[#111111] border-2 border-[#111111] bg-[#FFC0CB] hover:bg-[#FF6B6B]"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Delete
        </Button>
      ) : (
        <>
          <Button
            type="button"
            variant="danger"
            size="sm"
            disabled={deleting}
            aria-label={`Confirm delete ${listTitle}`}
            onClick={handleConfirmDelete}
          >
            {deleting ? "Deleting..." : "Confirm Delete"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={deleting}
            onClick={() => {
              setConfirming(false);
              setError(null);
            }}
          >
            Cancel
          </Button>
        </>
      )}
      {error ? (
        <span role="alert" className="text-xs font-medium text-red-600">
          {error}
        </span>
      ) : null}
    </div>
  );
}
