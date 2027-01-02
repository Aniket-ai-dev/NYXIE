import type { ModuleKey } from "@/lib/config";

export type AiProviderName = "openai" | "google" | "anthropic";

export interface AiConnectionRow {
  id: string;
  user_id: string;
  provider: AiProviderName;
  model_id: string;
  label: string;
  encrypted_key: string;
  key_iv: string;
  key_auth_tag: string;
  key_last4: string;
  is_active: boolean;
  last_validated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SafeAiConnectionDTO {
  id: string;
  provider: AiProviderName;
  model_id: string;
  label: string;
  key_last4: string;
  is_active: boolean;
  last_validated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AiConsentScopes {
  nutrition: boolean;
  wellness: boolean;
  reflections: boolean;
  finance: boolean;
}

export interface AiPreferencesRow {
  id: string;
  user_id: string;
  ai_enabled: boolean;
  preferred_provider: AiProviderName;
  preferred_model_id: string;
  allow_insights_on_dashboard: boolean;
  auto_apply_mutations?: boolean;
  consent_scopes?: AiConsentScopes;
  created_at: string;
  updated_at: string;
}

export type PendingAiMutationType =
  | "update_schedule_preferences"
  | "update_notification_preferences"
  | "create_routine"
  | "update_routine"
  | "delete_routine"
  | "add_routine_step"
  | "update_routine_step"
  | "delete_routine_step"
  | "create_task"
  | "update_task"
  | "delete_task"
  | "create_reminder"
  | "update_reminder"
  | "delete_reminder"
  | "create_habit"
  | "update_habit"
  | "delete_habit"
  | "log_habit"
  | "create_goal"
  | "update_goal"
  | "delete_goal"
  | "add_goal_milestone"
  | "toggle_goal_milestone"
  | "create_wallet"
  | "create_budget"
  | "update_budget"
  | "delete_budget"
  | "create_transaction"
  | "update_transaction"
  | "delete_transaction"
  | "create_recurring_transaction"
  | "update_recurring_transaction"
  | "delete_recurring_transaction"
  | "create_product"
  | "update_product"
  | "delete_product"
  | "record_product_price"
  | "create_shopping_list"
  | "add_shopping_list_items"
  | "update_shopping_list_item"
  | "delete_shopping_list_item"
  | "delete_shopping_list"
  | "confirm_shopping_list_purchase"
  | "create_food_item"
  | "update_food_item"
  | "delete_food_item"
  | "create_meal"
  | "update_meal"
  | "delete_meal"
  | "log_meal_entry"
  | "update_meal_entry"
  | "delete_meal_entry"
  | "update_nutrition_goals"
  | "push_meal_to_shopping_list";

export interface AiUndoSnapshot {
  kind:
    | "delete_entity"
    | "restore_entity"
    | "restore_preferences"
    | "restore_notification_preferences";
  module: ModuleKey | "notifications" | "preferences";
  entityType: string;
  entityId: string;
  parentId?: string;
  previousData?: Record<string, unknown> | null;
  extraCreatedIds?: Array<{
    entityType: string;
    entityId: string;
    parentId?: string;
  }>;
}

export type PendingAiActionStatus =
  | "pending"
  | "confirming"
  | "confirmed"
  | "discarded"
  | "reverting"
  | "reverted"
  | "failed";

export interface PendingConfirmationAction {
  actionId: string;
  toolName: PendingAiMutationType;
  summary: string;
  payload: Record<string, unknown>;
  status: PendingAiActionStatus;
  resultEntityId?: string;
  moduleKey?: ModuleKey;
  targetHref?: string;
  undoSnapshot?: AiUndoSnapshot | null;
  errorMessage?: string;
}

export interface AiConversationRow {
  id: string;
  user_id: string;
  title: string;
  provider: string;
  model_id: string;
  created_at: string;
  updated_at: string;
}

export interface AiMessageMeta {
  executionMode: "auto" | "preview";
  engine: "byok" | "server_env" | "local_parser";
  autoEnabledModules?: ModuleKey[];
}

export interface AiMessageRow {
  id: string;
  user_id: string;
  conversation_id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  tool_calls: Array<{ toolName: string; args: Record<string, unknown> }>;
  pending_confirmation: PendingConfirmationAction[];
  meta?: AiMessageMeta;
  created_at: string;
}

export interface AiUsageLogRow {
  id: string;
  user_id: string;
  provider: string;
  model_id: string;
  action_type: string;
  tool_names: string[];
  prompt_tokens: number;
  completion_tokens: number;
  status: "success" | "rejected" | "error";
  error_code: string | null;
  created_at: string;
}
