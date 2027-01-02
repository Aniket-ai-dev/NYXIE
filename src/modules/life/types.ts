export type JoyCategory =
  | "experience"
  | "skill"
  | "book"
  | "destination"
  | "milestone";

export interface JoyItemRow {
  id: string;
  user_id: string;
  title: string;
  category: JoyCategory;
  notes: string;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TravelItemRow {
  id: string;
  user_id: string;
  destination: string;
  planned_date_local: string | null;
  budget_minor: number;
  currency: string;
  visited: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

/**
 * Hard server-side lock (Q2) + server-envelope AES-256-GCM encryption (Q3).
 * Ciphertext is never returned to the client before `reveal_at_local`.
 */
export interface FutureLetterRow {
  id: string;
  user_id: string;
  title: string;
  reveal_date_local: string;
  ciphertext: string;
  iv: string;
  auth_tag: string;
  created_at: string;
  updated_at: string;
}

export interface SafeFutureLetterDTO {
  id: string;
  title: string;
  reveal_date_local: string;
  unlocked: boolean;
  body: string | null;
  created_at: string;
}
