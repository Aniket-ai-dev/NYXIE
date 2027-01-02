"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  EditorialCard,
  Input,
  Label,
  StatusBanner,
} from "@/components/ui/primitives";
import type { NutritionGoalsRow } from "@/modules/nutrition/types";

export function NutritionGoalsClient({ goals }: { goals: NutritionGoalsRow }) {
  const router = useRouter();
  const [calories, setCalories] = useState(String(goals.daily_calories));
  const [protein, setProtein] = useState(String(goals.daily_protein_g));
  const [carbs, setCarbs] = useState(String(goals.daily_carbs_g));
  const [fat, setFat] = useState(String(goals.daily_fat_g));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "success" | "error" } | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/nutrition/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          daily_calories: Number(calories) || 2000,
          daily_protein_g: Number(protein) || 0,
          daily_carbs_g: Number(carbs) || 0,
          daily_fat_g: Number(fat) || 0,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? "Failed to save targets.");
      }
      setMessage({ text: "Daily nutrition targets updated.", tone: "success" });
      router.refresh();
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : "Could not save targets.",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <EditorialCard>
      <h2 className="text-lg font-semibold">Configurable Daily Targets</h2>
      <form onSubmit={handleSave} className="mt-4 space-y-4">
        {message ? (
          <StatusBanner tone={message.tone} message={message.text} />
        ) : null}
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <Label htmlFor="goal-kcal">Calories (kcal)</Label>
            <Input
              id="goal-kcal"
              type="number"
              min={100}
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="goal-protein">Protein (g)</Label>
            <Input
              id="goal-protein"
              type="number"
              min={0}
              value={protein}
              onChange={(e) => setProtein(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="goal-carbs">Carbs (g)</Label>
            <Input
              id="goal-carbs"
              type="number"
              min={0}
              value={carbs}
              onChange={(e) => setCarbs(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="goal-fat">Fat (g)</Label>
            <Input
              id="goal-fat"
              type="number"
              min={0}
              value={fat}
              onChange={(e) => setFat(e.target.value)}
            />
          </div>
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Update Targets"}
          </Button>
        </div>
      </form>
    </EditorialCard>
  );
}
