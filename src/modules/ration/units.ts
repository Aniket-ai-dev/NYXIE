import { assertSafeMinorUnits, sumMinor } from "@/lib/money";
import type {
  ProductPriceRow,
  RationUnit,
  ShoppingListItemRow,
} from "./types";

/**
 * Converts a quantity in a metric/count unit to its normalized base unit.
 * - kg -> g (*1000)
 * - litre -> ml (*1000)
 * - dozen -> piece (*12)
 */
export function convertQuantity(
  quantity: number,
  fromUnit: RationUnit,
  toUnit: RationUnit
): number {
  if (fromUnit === toUnit) return quantity;

  if (fromUnit === "kg" && toUnit === "g") return quantity * 1000;
  if (fromUnit === "g" && toUnit === "kg") return quantity / 1000;

  if (fromUnit === "litre" && toUnit === "ml") return quantity * 1000;
  if (fromUnit === "ml" && toUnit === "litre") return quantity / 1000;

  if (fromUnit === "dozen" && toUnit === "piece") return quantity * 12;
  if (fromUnit === "piece" && toUnit === "dozen") return quantity / 12;

  throw new Error(`Incompatible unit conversion: ${fromUnit} -> ${toUnit}`);
}

/**
 * Computes line-item cost in integer minor units using milli-quantity scaling
 * (quantity * 1000 rounded to integer) before dividing by 1000 to avoid float drift.
 */
export function computeLineCostMinor(
  quantity: number,
  unitPriceMinor: number
): number {
  assertSafeMinorUnits(unitPriceMinor, "unitPriceMinor");
  if (quantity < 0 || !Number.isFinite(quantity)) {
    throw new Error("Quantity must be a finite non-negative number.");
  }
  const milliQty = Math.round(quantity * 1000);
  return Math.round((milliQty * unitPriceMinor) / 1000);
}

export function computeShoppingListTotals(
  items: readonly ShoppingListItemRow[]
): {
  estimatedTotalMinor: number;
  actualTotalMinor: number;
  totalItems: number;
  checkedCount: number;
  purchasedCount: number;
} {
  const activeItems = items.filter((i) => i.status !== "skipped");
  const estimatedTotalMinor = sumMinor(
    activeItems.map((i) =>
      computeLineCostMinor(i.quantity, i.estimated_unit_price_minor)
    )
  );
  const actualTotalMinor = sumMinor(
    activeItems
      .filter((i) => i.status === "purchased")
      .map((i) =>
        computeLineCostMinor(
          i.quantity,
          i.actual_unit_price_minor ?? i.estimated_unit_price_minor
        )
      )
  );

  return {
    estimatedTotalMinor,
    actualTotalMinor,
    totalItems: activeItems.length,
    checkedCount: activeItems.filter(
      (i) => i.status === "in_cart" || i.status === "purchased"
    ).length,
    purchasedCount: activeItems.filter((i) => i.status === "purchased").length,
  };
}

export function summarizePriceHistory(prices: readonly ProductPriceRow[]): {
  latestMinor: number | null;
  minMinor: number | null;
  maxMinor: number | null;
  avgMinor: number | null;
  deltaFromPreviousMinor: number | null;
} {
  if (!prices.length) {
    return {
      latestMinor: null,
      minMinor: null,
      maxMinor: null,
      avgMinor: null,
      deltaFromPreviousMinor: null,
    };
  }
  const sorted = [...prices].sort((a, b) =>
    b.observed_at.localeCompare(a.observed_at)
  );
  const values = sorted.map((p) => p.unit_price_minor);
  const latest = sorted[0]!.unit_price_minor;
  const previous = sorted[1]?.unit_price_minor ?? null;

  return {
    latestMinor: latest,
    minMinor: Math.min(...values),
    maxMinor: Math.max(...values),
    avgMinor: Math.round(sumMinor(values) / values.length),
    deltaFromPreviousMinor: previous !== null ? latest - previous : null,
  };
}
