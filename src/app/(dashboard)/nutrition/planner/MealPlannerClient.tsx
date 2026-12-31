"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
import { apiMutate } from "@/lib/client/api";
import type { MealRow, MealSlot } from "@/modules/nutrition/types";
import type { ShoppingListRow } from "@/modules/ration/types";

export function MealPlannerClient({
  meals,
  shoppingLists,
  todayLocal,
}: {
  meals: MealRow[];
  shoppingLists: ShoppingListRow[];
  todayLocal: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slot, setSlot] = useState<MealSlot>("lunch");
  const [plannedDate, setPlannedDate] = useState(todayLocal);
  const [ingredientsText, setIngredientsText] = useState(
    "Rice:250:g, Toor Dal:100:g"
  );
  const activeLists = shoppingLists.filter((l) => l.status !== "purchased");
  const [targetListId, setTargetListId] = useState(activeLists[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<"error" | "success" | "info">(
    "info"
  );

  async function handleCreateMeal(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const parsedIngredients = ingredientsText
        .split(",")
        .map((chunk) => chunk.trim())
        .filter(Boolean)
        .map((chunk) => {
          const [name, qtyStr, unitStr] = chunk.split(":").map((s) => s.trim());
          return {
            name: name || "Ingredient",
            quantity: Number(qtyStr) || 1,
            unit: (unitStr as "kg" | "g" | "litre" | "ml" | "packet" | "piece" | "dozen" | "custom") || "g",
          };
        });

      const res = await apiMutate("/api/nutrition/meals", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: {
          title,
          meal_slot: slot,
          planned_date_local: plannedDate,
          notes: "",
          ingredients_json: parsedIngredients,
        },
      });
      if (!res.ok) throw new Error(res.error ?? "Failed to save meal plan.");
      setTitle("");
      setStatusTone("success");
      setStatusMsg("Meal added to planner.");
      router.refresh();
    } catch (err) {
      setStatusTone("error");
      setStatusMsg(err instanceof Error ? err.message : "Could not add meal.");
    } finally {
      setSaving(false);
    }
  }

  async function pushToGrocery(mealId: string) {
    setStatusMsg(null);
    const res = await apiMutate<{ addedCount?: number }>(
      "/api/nutrition/to-shopping-list",
      {
        method: "POST",
        body: {
          meal_id: mealId,
          ...(targetListId ? { shopping_list_id: targetListId } : {}),
        },
      }
    );
    if (!res.ok) {
      setStatusTone("error");
      setStatusMsg(res.error ?? "Failed to push ingredients.");
      return;
    }
    setStatusTone("success");
    setStatusMsg(
      `Added ${res.data?.addedCount ?? 0} ingredient(s) to your shopping list without altering your budget.`
    );
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <EditorialCard>
        <h2 className="text-lg font-semibold">Plan a Meal</h2>
        <form onSubmit={handleCreateMeal} className="mt-4 space-y-4">
          {statusMsg ? <StatusBanner tone={statusTone} message={statusMsg} /> : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="meal-title">Meal Name</Label>
              <Input
                id="meal-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Dal Rice & Sabzi"
                required
              />
            </div>
            <div>
              <Label htmlFor="meal-slot">Slot</Label>
              <Select
                id="meal-slot"
                value={slot}
                onChange={(e) => setSlot(e.target.value as MealSlot)}
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="meal-date">Planned Date</Label>
              <Input
                id="meal-date"
                type="date"
                value={plannedDate}
                onChange={(e) => setPlannedDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div>
            <Label htmlFor="meal-ingredients">
              Ingredients (comma-separated: Name:Qty:Unit)
            </Label>
            <Input
              id="meal-ingredients"
              value={ingredientsText}
              onChange={(e) => setIngredientsText(e.target.value)}
              placeholder="Basmati Rice:1:kg, Milk:1:litre"
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Planned Meal"}
            </Button>
          </div>
        </form>
      </EditorialCard>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold">Planned Meals</h2>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold">Target shopping list:</span>
          <select
            aria-label="Target shopping list"
            value={targetListId}
            onChange={(e) => setTargetListId(e.target.value)}
            className="min-h-[40px] rounded-xl border-2 border-[#111111] bg-[var(--input-bg)] px-3 text-base sm:text-xs font-semibold text-[var(--text-primary)]"
          >
            <option value="">Create new grocery list</option>
            {activeLists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {meals.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {meals.map((meal) => (
            <EditorialCard key={meal.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold">{meal.title}</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {meal.planned_date_local}
                  </p>
                </div>
                <Badge tone="olive">{meal.meal_slot}</Badge>
              </div>
              {meal.ingredients_json.length ? (
                <ul className="text-xs text-[var(--text-secondary)] space-y-1">
                  {meal.ingredients_json.map((ing, i) => (
                    <li key={i}>
                      • {ing.name} ({ing.quantity} {ing.unit})
                    </li>
                  ))}
                </ul>
              ) : null}
              {meal.ingredients_json.length ? (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => pushToGrocery(meal.id)}
                  >
                    Send Ingredients to Shopping List
                  </Button>
                </div>
              ) : null}
            </EditorialCard>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No planned meals yet"
          description="Create meals above and push ingredients straight to your grocery lists."
        />
      )}
    </div>
  );
}
