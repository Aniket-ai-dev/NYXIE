"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  EditorialCard,
  Input,
  Label,
  Select,
  StatusBanner,
} from "@/components/ui/primitives";
import { apiMutate } from "@/lib/client/api";
import type { FoodItemRow, MealSlot } from "@/modules/nutrition/types";

export function FoodLogClient({ foods }: { foods: FoodItemRow[] }) {
  const router = useRouter();
  const [selectedFoodId, setSelectedFoodId] = useState("");
  const [foodName, setFoodName] = useState("");
  const [mealSlot, setMealSlot] = useState<MealSlot>("lunch");
  const [servings, setServings] = useState("1");
  const [calories, setCalories] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fat, setFat] = useState("");
  const [isEstimated, setIsEstimated] = useState(true);
  const [saveToCatalogue, setSaveToCatalogue] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  function pickFood(id: string) {
    setSelectedFoodId(id);
    const f = foods.find((x) => x.id === id);
    if (!f) return;
    setFoodName(f.name);
    setCalories(String(f.calories));
    setProtein(String(f.protein_g));
    setCarbs(String(f.carbs_g));
    setFat(String(f.fat_g));
    setIsEstimated(f.is_estimated);
  }

  async function handleLog(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      let foodItemId = selectedFoodId || null;
      if (saveToCatalogue && !foodItemId) {
        const fRes = await apiMutate<{ food?: FoodItemRow }>(
          "/api/nutrition/foods",
          {
            method: "POST",
            headers: { "Idempotency-Key": crypto.randomUUID() },
            body: {
              name: foodName,
              serving_size: 1,
              serving_unit: "serving",
              calories: Number(calories) || 0,
              protein_g: Number(protein) || 0,
              carbs_g: Number(carbs) || 0,
              fat_g: Number(fat) || 0,
              is_estimated: isEstimated,
              source_note: isEstimated ? "User estimate" : "Label verified",
            },
          }
        );
        if (!fRes.ok) {
          throw new Error(fRes.error ?? "Failed to save custom food.");
        }
        foodItemId = fRes.data?.food?.id ?? null;
      }

      const res = await apiMutate("/api/nutrition/entries", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: {
          food_item_id: foodItemId,
          food_name: foodName,
          meal_slot: mealSlot,
          servings: Number(servings) || 1,
          calories: Number(calories) || 0,
          protein_g: Number(protein) || 0,
          carbs_g: Number(carbs) || 0,
          fat_g: Number(fat) || 0,
          is_estimated: isEstimated,
        },
      });
      if (!res.ok) throw new Error(res.error ?? "Failed to log meal.");
      router.push("/nutrition");
      router.refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not log food.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <EditorialCard>
      <form onSubmit={handleLog} className="space-y-4">
        {msg ? <StatusBanner tone="error" message={msg} /> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="food-pick">Pick Saved Food (Optional)</Label>
            <Select
              id="food-pick"
              value={selectedFoodId}
              onChange={(e) => pickFood(e.target.value)}
            >
              <option value="">Custom entry...</option>
              {foods.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.calories} kcal)
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="food-name">Food / Dish Name</Label>
            <Input
              id="food-name"
              value={foodName}
              onChange={(e) => setFoodName(e.target.value)}
              placeholder="e.g. Oats & Banana Bowl"
              required
            />
          </div>
          <div>
            <Label htmlFor="food-slot">Meal Slot</Label>
            <Select
              id="food-slot"
              value={mealSlot}
              onChange={(e) => setMealSlot(e.target.value as MealSlot)}
            >
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
              <option value="snack">Snack</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="food-servings">Servings</Label>
            <Input
              id="food-servings"
              type="number"
              step="0.25"
              min="0.25"
              value={servings}
              onChange={(e) => setServings(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <Label htmlFor="log-kcal">Calories / serving</Label>
            <Input
              id="log-kcal"
              type="number"
              min={0}
              placeholder="e.g. 350"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="log-p">Protein (g)</Label>
            <Input
              id="log-p"
              type="number"
              min={0}
              placeholder="e.g. 15"
              value={protein}
              onChange={(e) => setProtein(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="log-c">Carbs (g)</Label>
            <Input
              id="log-c"
              type="number"
              min={0}
              placeholder="e.g. 45"
              value={carbs}
              onChange={(e) => setCarbs(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="log-f">Fat (g)</Label>
            <Input
              id="log-f"
              type="number"
              min={0}
              placeholder="e.g. 10"
              value={fat}
              onChange={(e) => setFat(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isEstimated}
              onChange={(e) => setIsEstimated(e.target.checked)}
              className="h-4 w-4 accent-[#111111]"
            />
            <span>Label macros as editable estimate</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={saveToCatalogue}
              onChange={(e) => setSaveToCatalogue(e.target.checked)}
              className="h-4 w-4 accent-[#111111]"
            />
            <span>Save to custom food catalogue</span>
          </label>
        </div>

        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" onClick={() => router.back()}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Logging..." : "Log Meal Entry"}
          </Button>
        </div>
      </form>
    </EditorialCard>
  );
}
