export type WalletType = "cash" | "bank" | "upi" | "card" | "savings" | "other";
export type TransactionType = "income" | "expense" | "transfer";
export type TransactionStatus = "planned" | "reserved" | "actual" | "cancelled";
export type TransactionSourceModule =
  | "manual"
  | "ration"
  | "recurring"
  | "ai"
  | "savings";

export interface WalletRow {
  id: string;
  user_id: string;
  name: string;
  type: WalletType;
  currency: string;
  opening_balance_minor: number;
  current_balance_minor: number;
  is_archived: boolean;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface BudgetRow {
  id: string;
  user_id: string;
  name: string;
  period_type: "monthly" | "custom";
  period_start: string;
  period_end: string;
  total_limit_minor: number;
  currency: string;
  alert_threshold_pct: number;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface BudgetCategoryRow {
  id: string;
  user_id: string;
  budget_id: string;
  name: string;
  allocated_minor: number;
  color: string;
  icon: string;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface TransactionRow {
  id: string;
  user_id: string;
  wallet_id: string | null;
  destination_wallet_id?: string | null;
  budget_id: string | null;
  category_id: string | null;
  type: TransactionType;
  status: TransactionStatus;
  amount_minor: number;
  currency: string;
  category_name: string;
  payment_method: string;
  merchant_or_title: string;
  notes: string;
  source_module: TransactionSourceModule;
  source_id: string | null;
  receipt_path: string | null;
  occurred_at: string;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecurringTransactionRow {
  id: string;
  user_id: string;
  wallet_id: string | null;
  budget_id: string | null;
  type: "income" | "expense";
  amount_minor: number;
  currency: string;
  title: string;
  category_name: string;
  rrule_text: string;
  timezone: string;
  next_run_at: string;
  is_active: boolean;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface BudgetSummarySnapshot {
  budgetId: string;
  name: string;
  currency: string;
  totalLimitMinor: number;
  actualSpendMinor: number;
  reservedMinor: number;
  plannedMinor: number;
  actualIncomeMinor: number;
  remainingMinor: number;
  utilizationPct: number;
  alertTriggered: boolean;
}
