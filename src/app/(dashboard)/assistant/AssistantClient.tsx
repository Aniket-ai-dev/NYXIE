"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, RotateCcw, Sparkles, Wand2 } from "lucide-react";
import {
  Badge,
  Button,
  EditorialCard,
  EmptyState,
  StatusBanner,
  Textarea,
} from "@/components/ui/primitives";
import { formatUtcInUserTz } from "@/lib/date";
import { formatAiToolLabel } from "@/lib/format/labels";
import type {
  AiMessageRow,
  AiPreferencesRow,
  PendingConfirmationAction,
  SafeAiConnectionDTO,
} from "@/modules/ai/types";

const SAMPLE_PROMPTS: Array<{ label: string; text: string }> = [
  {
    label: "Full Day Schedule",
    text: "I wake up at 6:30 AM and sleep at 10:30 PM. Morning routine from 6:45 to 7:15 AM: meditation 15 mins, stretching 15 mins. Gym from 7:30 to 8:30 AM on Mon, Wed, Fri. Deep work 9:30 to 1:00 PM on weekdays. Dentist appointment tomorrow at 4pm. Habit: read 20 pages daily.",
  },
  {
    label: "Meals & Groceries",
    text: "Breakfast: oats with banana (350 kcal, 15g protein). Lunch at 1:30 PM: dal rice (550 kcal). Set daily calorie target 2200 kcal and 120g protein. Buy 5kg basmati rice, 2 litre milk, 1 dozen eggs for weekly groceries.",
  },
  {
    label: "Budget, Bills & Goals",
    text: "Set monthly budget 25000 INR. Recurring bill: rent 15000 on the 1st of every month. Spent 450 on coffee today. Remind me to pay electricity bill tomorrow at 10am. Goal: save 100000 INR by 2027-06-30.",
  },
];

function getModuleBadgeLabel(act: PendingConfirmationAction): string {
  if (act.toolName === "update_schedule_preferences") return "Preferences";
  if (act.toolName === "update_notification_preferences") return "Notifications";
  switch (act.moduleKey) {
    case "routine":
      return act.toolName.includes("routine")
        ? "Routines"
        : act.toolName.includes("reminder")
          ? "Reminders"
          : "Tasks";
    case "habits":
      return "Habits";
    case "goals":
      return "Goals";
    case "finance":
      return "Finance";
    case "ration":
      return "Ration";
    case "nutrition":
      return "Nutrition";
    default:
      return "Workspace";
  }
}

export function AssistantClient({
  timezone,
  preferences,
  connections,
  initialMessages,
}: {
  timezone: string;
  preferences: AiPreferencesRow;
  connections: SafeAiConnectionDTO[];
  initialMessages: AiMessageRow[];
}) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [executionMode, setExecutionMode] = useState<"auto" | "preview">(
    preferences.auto_apply_mutations === true ? "auto" : "preview"
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const activeConnection = connections.find(
    (c) => c.provider === preferences.preferred_provider && c.is_active
  );
  const isLlmReady = preferences.ai_enabled && Boolean(activeConnection);

  async function readJsonSafe(
    res: Response
  ): Promise<{ error?: string }> {
    const text = await res.text();
    if (!text) return {};
    try {
      return JSON.parse(text) as { error?: string };
    } catch {
      return {
        error:
          res.status === 504
            ? "The AI provider timed out before responding. Please retry or switch to another active model in AI Provider Config."
            : `Request failed (HTTP ${res.status || 500}). Please try again.`,
      };
    }
  }

  async function submitPrompt() {
    if (!prompt.trim() || sending) return;
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: prompt, executionMode }),
        signal: AbortSignal.timeout(110_000),
      });
      const json = await readJsonSafe(res);
      if (!res.ok) throw new Error(json.error ?? "Assistant request failed.");
      setPrompt("");
      router.refresh();
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError") {
        setError(
          "The AI request timed out before finishing. Try again or switch to another active model in Manage Keys & Usage."
        );
      } else {
        setError(
          err instanceof Error ? err.message : "Could not send message."
        );
      }
    } finally {
      setSending(false);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    await submitPrompt();
  }

  async function handleDecision(
    messageId: string,
    actionId: string,
    decision: "confirm" | "discard"
  ) {
    const key = `${messageId}:${actionId}`;
    setBusyKey(key);
    setError(null);
    try {
      const res = await fetch("/api/ai/confirm-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId, actionId, decision }),
      });
      const json = await readJsonSafe(res);
      if (!res.ok) throw new Error(json.error ?? "Confirmation failed.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUndo(messageId: string, actionId: string) {
    const key = `undo:${messageId}:${actionId}`;
    setBusyKey(key);
    setError(null);
    try {
      const res = await fetch("/api/ai/undo-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId, actionId }),
      });
      const json = await readJsonSafe(res);
      if (!res.ok) throw new Error(json.error ?? "Undo failed.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not undo action.");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {!isLlmReady ? (
        <EditorialCard className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="olive">Manual Mode Active</Badge>
              <Badge tone="lemon">Built-In Schedule Parser Ready</Badge>
            </div>
            <Link
              href="/settings/ai"
              className="text-xs font-extrabold text-[var(--text-primary)] underline decoration-2 decoration-[#F4D738] underline-offset-2"
            >
              Configure Optional BYOK AI →
            </Link>
          </div>
          <h2 className="text-lg font-semibold">
            Built-in Paragraph Automation is ready (BYOK LLM is optional)
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Every budgeting, ration, routine, habit, nutrition, and goal feature
            works 100% manually without AI—and you can paste your schedule
            paragraph below right now using the built-in zero-cost parser.
            Connect your own encrypted OpenAI, Gemini, or Anthropic key in AI
            Provider Config anytime for full conversational edits.
          </p>
        </EditorialCard>
      ) : (
        <EditorialCard className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="cyan">
              <Sparkles className="h-3 w-3" />
              LLM Connected
            </Badge>
            <span>
              <strong>{activeConnection?.provider.toUpperCase()}</strong> ·{" "}
              {preferences.preferred_model_id || activeConnection?.model_id} (key ••••
              {activeConnection?.key_last4})
            </span>
          </div>
          <Link
            href="/settings/ai"
            className="text-xs font-extrabold text-[var(--text-primary)] underline decoration-2 decoration-[#F4D738] underline-offset-2"
          >
            Manage Keys &amp; Usage
          </Link>
        </EditorialCard>
      )}

      {/* Multi-line Paragraph Schedule Composer */}
      <EditorialCard className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#F4D738]">
              <Wand2 className="h-4 w-4 text-[#111111]" />
            </span>
            <div>
              <h2 className="text-base font-extrabold">
                Tell the AI your schedule or plan in a paragraph
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Covers routines, tasks, reminders, habits, goals, meals,
                groceries, budgets, expenses &amp; wake/sleep times ({timezone}).
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Execution mode"
            className="inline-flex items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] p-1 text-xs font-bold shadow-[2px_2px_0_var(--shadow-ink)]"
          >
            <button
              type="button"
              onClick={() => setExecutionMode("auto")}
              className={`min-h-[32px] rounded-lg px-2.5 py-1 cursor-pointer transition-colors ${
                executionMode === "auto"
                  ? "bg-[#BAFCA2] text-[#111111] border border-[#111111]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Auto-Apply (with Undo)
            </button>
            <button
              type="button"
              onClick={() => setExecutionMode("preview")}
              className={`min-h-[32px] rounded-lg px-2.5 py-1 cursor-pointer transition-colors ${
                executionMode === "preview"
                  ? "bg-[#FDFD96] text-[#111111] border border-[#111111]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Preview First
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--text-muted)]">
            Try sample:
          </span>
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => setPrompt(sample.text)}
              className="min-h-[32px] rounded-full border-[1.5px] border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3 py-1 text-xs font-bold text-[var(--text-primary)] hover:bg-[#FDFD96] hover:text-[#111111] transition-colors cursor-pointer"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSend} className="space-y-3">
          <Textarea
            aria-label="Describe your schedule or updates in a paragraph"
            rows={4}
            className="min-h-[120px] resize-y"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                void submitPrompt();
              }
            }}
            placeholder="e.g. I wake up at 6:30 AM and sleep at 10:30 PM. Morning routine 6:45-7:15 AM: meditate 15 mins, stretch 15 mins. Gym 7:30-8:30 AM Mon/Wed/Fri. Dentist Friday at 4pm. Eat oats (350 kcal) for breakfast. Buy 5kg rice and 2 litre milk. Monthly budget 25000 INR. Habit: read 20 pages daily..."
            disabled={sending}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--text-muted)]">
              Tip: Press Ctrl+Enter (or Cmd+Enter) to submit. Disabled modules
              like Nutrition auto-enable when used.
            </span>
            <Button
              type="submit"
              disabled={sending || !prompt.trim()}
              size="lg"
            >
              {sending
                ? executionMode === "auto"
                  ? "Building & Applying..."
                  : "Preparing Preview..."
                : executionMode === "auto"
                  ? "Build & Apply Schedule"
                  : "Preview Actions"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      {error ? <StatusBanner tone="error" message={error} /> : null}

      {initialMessages.length ? (
        <div className="space-y-4">
          {initialMessages.map((msg) => {
            const actions = msg.pending_confirmation ?? [];
            const pendingCount = actions.filter(
              (a) => a.status === "pending"
            ).length;
            const confirmedUndoableCount = actions.filter(
              (a) => a.status === "confirmed" && Boolean(a.undoSnapshot)
            ).length;

            return (
              <EditorialCard
                key={msg.id}
                className={
                  msg.role === "user"
                    ? "border-[var(--border-warm)]"
                    : "bg-[var(--surface-elevated)]"
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={msg.role === "user" ? "brand" : "olive"}>
                      {msg.role === "user" ? "You" : "Assistant"}
                    </Badge>
                    {msg.meta?.engine ? (
                      <Badge tone="neutral">
                        {msg.meta.engine === "local_parser"
                          ? "Local Parser"
                          : msg.meta.engine === "byok"
                            ? "BYOK LLM"
                            : "Server AI"}
                      </Badge>
                    ) : null}
                    {msg.meta?.autoEnabledModules?.length ? (
                      <Badge tone="mint">
                        Auto-enabled:{" "}
                        {msg.meta.autoEnabledModules.join(", ")}
                      </Badge>
                    ) : null}
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {formatUtcInUserTz(msg.created_at, timezone)}
                  </span>
                </div>

                <p className="text-sm whitespace-pre-wrap leading-relaxed">
                  {msg.content}
                </p>

                {actions.length ? (
                  <div className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-3">
                    {/* Batch Controls Header */}
                    {pendingCount > 0 || confirmedUndoableCount > 0 ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-xs">
                        <span className="font-extrabold text-[var(--text-primary)]">
                          {pendingCount > 0
                            ? `${pendingCount} action(s) awaiting confirmation`
                            : `${confirmedUndoableCount} change(s) applied to website`}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          {pendingCount > 0 ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyKey === `${msg.id}:all`}
                                onClick={() =>
                                  handleDecision(msg.id, "all", "confirm")
                                }
                              >
                                {busyKey === `${msg.id}:all`
                                  ? "Applying All..."
                                  : `Apply All (${pendingCount})`}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={busyKey === `${msg.id}:all`}
                                onClick={() =>
                                  handleDecision(msg.id, "all", "discard")
                                }
                              >
                                Discard All
                              </Button>
                            </>
                          ) : null}
                          {confirmedUndoableCount > 0 ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={busyKey === `undo:${msg.id}:all`}
                              onClick={() => handleUndo(msg.id, "all")}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              {busyKey === `undo:${msg.id}:all`
                                ? "Undoing..."
                                : `Undo All (${confirmedUndoableCount})`}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}

                    {/* Individual Action Cards */}
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {actions.map((act) => (
                        <div
                          key={act.actionId}
                          className="flex flex-col justify-between rounded-2xl border-2 border-[var(--border-subtle)] bg-[var(--bg-cream)]/75 p-3.5 text-sm"
                        >
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge tone="lavender">
                                  {getModuleBadgeLabel(act)}
                                </Badge>
                                <span className="text-xs font-bold text-[var(--text-muted)]">
                                  {formatAiToolLabel(act.toolName)}
                                </span>
                              </div>
                              <Badge
                                tone={
                                  act.status === "confirmed"
                                    ? "olive"
                                    : act.status === "reverted"
                                      ? "cyan"
                                      : act.status === "failed"
                                        ? "danger"
                                        : act.status === "discarded"
                                          ? "neutral"
                                          : "gold"
                                }
                              >
                                {act.status === "confirmed"
                                  ? "applied"
                                  : act.status}
                              </Badge>
                            </div>
                            <p className="mt-2 text-xs font-medium text-[var(--text-primary)]">
                              {act.summary}
                            </p>
                            {act.errorMessage ? (
                              <p className="mt-1 text-xs font-semibold text-red-700">
                                {act.errorMessage}
                              </p>
                            ) : null}
                          </div>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                            {act.status === "pending" ? (
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={
                                    busyKey === `${msg.id}:${act.actionId}`
                                  }
                                  onClick={() =>
                                    handleDecision(
                                      msg.id,
                                      act.actionId,
                                      "confirm"
                                    )
                                  }
                                >
                                  {busyKey === `${msg.id}:${act.actionId}`
                                    ? "Applying..."
                                    : "Confirm & Save"}
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={
                                    busyKey === `${msg.id}:${act.actionId}`
                                  }
                                  onClick={() =>
                                    handleDecision(
                                      msg.id,
                                      act.actionId,
                                      "discard"
                                    )
                                  }
                                >
                                  Discard
                                </Button>
                              </div>
                            ) : act.status === "confirmed" ? (
                              <>
                                {act.targetHref ? (
                                  <Link
                                    href={act.targetHref}
                                    className="inline-flex items-center gap-1 text-xs font-extrabold text-[var(--text-primary)] underline decoration-2 decoration-[#F4D738] underline-offset-2"
                                  >
                                    Open in {getModuleBadgeLabel(act)}
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                  </Link>
                                ) : (
                                  <span />
                                )}
                                {act.undoSnapshot ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={
                                      busyKey ===
                                      `undo:${msg.id}:${act.actionId}`
                                    }
                                    onClick={() =>
                                      handleUndo(msg.id, act.actionId)
                                    }
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    Undo
                                  </Button>
                                ) : null}
                              </>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </EditorialCard>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="Ready to build your schedule from a paragraph"
          description="Describe your wake/sleep times, routines, tasks, reminders, habits, goals, meals, groceries, or finances above—or tap a sample prompt to try it out."
        />
      )}
    </div>
  );
}
