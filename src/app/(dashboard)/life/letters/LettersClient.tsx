"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, MailOpen } from "lucide-react";
import { apiMutate } from "@/lib/client/api";
import type { SafeFutureLetterDTO } from "@/modules/life/types";
import {
  Button,
  ConfirmButton,
  EditorialCard,
  EmptyState,
  Input,
  Label,
  StatusBanner,
  Textarea,
} from "@/components/ui/primitives";

export function LettersClient({
  letters,
  defaultRevealDate,
}: {
  letters: SafeFutureLetterDTO[];
  defaultRevealDate: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [revealDate, setRevealDate] = useState(defaultRevealDate);
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSeal(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiMutate("/api/life/letters", {
        method: "POST",
        body: { title: title.trim(), reveal_date_local: revealDate, body },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not seal letter.");
        return;
      }
      setTitle("");
      setBody("");
      setSuccess(
        `Sealed with server-envelope encryption until ${revealDate}. Never sent to AI.`
      );
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    const res = await apiMutate(`/api/life/letters/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setError(res.error ?? "Could not delete letter.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <EditorialCard className="space-y-3">
        <p className="text-xs text-[var(--text-secondary)]">
          <strong>Privacy & Security:</strong> Letters use server-envelope
          AES-256-GCM encryption (direct client Firestore reads/writes are blocked).
          Sealed letters are never returned before their reveal date, never indexed
          in search, and never shared with AI providers.
        </p>
        <form onSubmit={handleSeal} className="space-y-3">
          {error ? <StatusBanner tone="error" message={error} /> : null}
          {success ? <StatusBanner tone="success" message={success} /> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="fl-title">Letter Title</Label>
              <Input
                id="fl-title"
                required
                placeholder="e.g. To myself on New Year's Day"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="fl-date">Reveal Date</Label>
              <Input
                id="fl-date"
                type="date"
                required
                value={revealDate}
                onChange={(e) => setRevealDate(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="fl-body">Message</Label>
            <Textarea
              id="fl-body"
              rows={4}
              required
              placeholder="Write something honest for your future self..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Sealing..." : "Seal Letter"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      {letters.length > 0 ? (
        <div className="space-y-3">
          {letters.map((l) => (
            <EditorialCard key={l.id} className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {l.unlocked ? (
                    <MailOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <h3 className="text-base font-extrabold">{l.title}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-[#111111] bg-[#FDFD96] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]">
                    {l.unlocked ? "Unlocked" : `Locked until ${l.reveal_date_local}`}
                  </span>
                  <ConfirmButton
                    label="Delete"
                    confirmLabel="Confirm Delete"
                    ariaLabel={`Delete letter ${l.title}`}
                    onConfirm={() => handleDelete(l.id)}
                  />
                </div>
              </div>
              {l.unlocked ? (
                <p className="whitespace-pre-wrap text-sm text-[var(--text-primary)] rounded-xl border border-[var(--border-ink)] bg-[var(--surface-elevated)] p-3">
                  {l.body ?? "Unable to decrypt letter content."}
                </p>
              ) : (
                <p className="text-xs italic text-[var(--text-muted)]">
                  Sealed server-side. Content stays encrypted and hidden until {l.reveal_date_local}.
                </p>
              )}
            </EditorialCard>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No letters sealed yet"
          description="Write a private time-capsule note encrypted until a future reveal date."
        />
      )}
    </div>
  );
}
