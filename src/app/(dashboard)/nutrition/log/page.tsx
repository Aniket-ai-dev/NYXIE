import { listFoodItems } from "@/modules/nutrition/service";
import { requireAuthenticatedUser } from "@/services/auth/session";
import { FoodLogClient } from "./FoodLogClient";

export default async function FoodLogPage() {
  const user = await requireAuthenticatedUser();
  const foods = await listFoodItems(user.id);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Log Food</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Enter editable calorie and macro estimates for breakfast, lunch,
          dinner, or snacks.
        </p>
      </div>
      <FoodLogClient foods={foods} />
    </div>
  );
}
