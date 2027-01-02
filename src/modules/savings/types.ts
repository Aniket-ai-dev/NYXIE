export type SavingsContributionKind =
  | "earmark"
  | "earmark_reversal"
  | "transfer"
  | "transfer_reversal";

export interface SavingsGoalRow {
  id: string;
  user_id: string;
  title: string;
  category: string;
  currency: string;
  target_amount_minor: number;
  /** Cached projection rebuilt strictly from immutable savings_contributions ledger. */
  earmarked_minor: number;
  transferred_minor: number;
  deadline_local: string | null;
  source_wallet_id: string | null;
  destination_wallet_id: string | null;
  status: "active" | "completed" | "archived";
  created_at: string;
  updated_at: string;
}

/**
 * Immutable append-only savings ledger record.
 * Never mutated or deleted after creation — reversals append a compensating entry.
 */
export interface SavingsContributionRow {
  id: string;
  user_id: string;
  goal_id: string;
  kind: SavingsContributionKind;
  /** Signed integer minor units (positive for add, negative for reversal). */
  amount_minor: number;
  currency: string;
  source_wallet_id: string | null;
  destination_wallet_id: string | null;
  /** Linked TransactionRow id for actual wallet-to-wallet transfers (null for virtual earmarks). */
  linked_transaction_id: string | null;
  reverses_contribution_id: string | null;
  note: string;
  idempotency_key: string | null;
  created_at: string;
}

export interface SavingsReconciliationReport {
  ok: boolean;
  goalId: string;
  cachedEarmarkedMinor: number;
  ledgerEarmarkedMinor: number;
  cachedTransferredMinor: number;
  ledgerTransferredMinor: number;
  goalDriftMinor: number;
  walletDriftMinor: number;
  orphanIds: string[];
}
