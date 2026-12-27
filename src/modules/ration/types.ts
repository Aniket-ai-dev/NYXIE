export type RationUnit =
  | "kg"
  | "g"
  | "litre"
  | "ml"
  | "packet"
  | "piece"
  | "dozen"
  | "custom";

export type ShoppingListType = "monthly_ration" | "weekly" | "custom";
export type ShoppingListStatus = "draft" | "active" | "purchased" | "archived";
export type ShoppingItemStatus = "planned" | "in_cart" | "purchased" | "skipped";

export interface ProductRow {
  id: string;
  user_id: string;
  name: string;
  category: string;
  default_unit: RationUnit;
  custom_unit_label: string | null;
  default_quantity: number;
  is_frequent: boolean;
  notes: string;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductPriceRow {
  id: string;
  user_id: string;
  product_id: string;
  unit_price_minor: number;
  unit: string;
  quantity_basis: number;
  store_name: string;
  observed_at: string;
  created_at: string;
}

export interface ShoppingListRow {
  id: string;
  user_id: string;
  title: string;
  list_type: ShoppingListType;
  is_template: boolean;
  status: ShoppingListStatus;
  target_budget_id: string | null;
  target_wallet_id: string | null;
  estimated_total_minor: number;
  actual_total_minor: number;
  linked_transaction_id: string | null;
  confirmed_at: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface ShoppingListItemRow {
  id: string;
  user_id: string;
  shopping_list_id: string;
  product_id: string | null;
  item_name: string;
  category: string;
  quantity: number;
  unit: RationUnit;
  estimated_unit_price_minor: number;
  actual_unit_price_minor: number | null;
  status: ShoppingItemStatus;
  notes: string;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}
