"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Circle } from "lucide-react";
import { apiMutate } from "@/lib/client/api";
import type { JoyCategory, JoyItemRow } from "@/modules/life/types";
import {
  Badge,
  Button,
  EditorialCard,
  EmptyState,
  Input,
  Label,
  Select,
  StatusBanner,
} from "@/components/ui/primitives";

export function JoyClient({ items }: { items: JoyItemRow[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<JoyCategory>("experience");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiMutate("/api/life/joy", {
        method: "POST",
        body: { title: title.trim(), category, notes: "" },
      });
      if (!res.ok) {
        setError(res.error ?? "Could not add item.");
        return;
      }
      setTitle("");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function toggle(item: JoyItemRow) {
    setError(null);
    const res = await apiMutate(`/api/life/joy/${item.id}`, {
      method: "PATCH",
      body: { completed: !item.completed },
    });
    if (!res.ok) {
      setError(res.error ?? "Could not update item.");
      return;
    }
    router.refresh();
  }

  const doneCount = items.filter((i) => i.completed).length;

  return (
    <div className="space-y-5">
      <EditorialCard>
        <form onSubmit={handleAdd} className="space-y-3">
          <h2 className="text-lg font-extrabold">
            Add to Your Joy List ({items.length}/27 ideas · {doneCount} experienced)
          </h2>
          {error ? <StatusBanner tone="error" message={error} /> : null}
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_auto] sm:items-end">
            <div>
              <Label htmlFor="joy-title">Experience / Skill / Book / Milestone</Label>
              <Input
                id="joy-title"
                required
                placeholder="e.g. Learn sourdough baking"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="joy-cat">Category</Label>
              <Select
                id="joy-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as JoyCategory)}
              >
                <option value="experience">Experience</option>
                <option value="skill">Skill</option>
                <option value="book">Book</option>
                <option value="destination">Destination</option>
                <option value="milestone">Milestone</option>
              </Select>
            </div>
            <Button type="submit" disabled={saving}>
              {saving ? "Adding..." : "Add Item"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      {items.length > 0 ? (
        <ul className="space-y-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] px-4 py-3 shadow-[2px_2px_0_var(--shadow-ink)]"
            >
              <button
                type="button"
                aria-pressed={item.completed}
                aria-label={`${item.completed ? "Unmark" : "Complete"} ${item.title}`}
                onClick={() => toggle(item)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
              >
                {item.completed ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 fill-[#BAFCA2] text-[#111111]" aria-hidden="true" />
                ) : (
                  <Circle className="h-5 w-5 shrink-0" aria-hidden="true" />
                )}
                <span className={`truncate text-sm font-bold ${item.completed ? "line-through opacity-60" : ""}`}>
                  {item.title}
                </span>
              </button>
              <Badge tone="lavender">{item.category}</Badge>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title="No joy list items yet"
          description="Collect up to 27 experiences, skills, books, places, or milestones you want to enjoy this year."
        />
      )}
    </div>
  );
}
