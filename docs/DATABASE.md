# Database Architecture — Personal Life OS (Cloud Firestore)

## 1. Core Firestore Data Model Conventions

1. **Hierarchical Tenant Ownership:** User-owned documents live cleanly under `/users/{uid}/...` in Cloud Firestore (`userDoc`, `userMetaDoc`, `userCollection` in `src/lib/firebase/firestore.ts`), giving O(1) structural tenant isolation without cross-tenant joins.
2. **Security Rules (`firestore.rules` & `storage.rules`):**
   - No recursive wildcard `match /users/{userId}/{document=**}` is granted (prevents OR-rule overrides).
   - All client writes are denied across Firestore and Firebase Storage (`allow write: if false;`); mutations run strictly server-side via Firebase Admin SDK.
   - Owner read-only allowlist covers explicit domain subcollections, the 6 `meta/*` keys, `ai_usage_logs`, and `audit_logs` (append-only; `create, update, delete: if false`).
   - Server-only collections (`_idempotency`, `ai_connections`, `push_subscriptions`, `_rate_limits`) deny both reads and writes.
   - Top-level `/notification_jobs/{jobId}` allows minute-level scheduler queries while restricting direct client reads to `resource.data.user_id == request.auth.uid` (writes denied).
   - Catch-all `match /{document=**}` defaults to `allow read, write: if false;`.
3. **Timestamps:** Stored strictly as UTC ISO-8601 strings (`occurred_at`, `scheduled_for`, `due_at`, `created_at`, `updated_at`) and projected into the user's IANA timezone (`user_preferences.timezone`) only on the presentation/scheduler boundary.
4. **Monetary Values:** Stored strictly as safe integer minor units (`*_minor`, e.g., paise for INR: `500000` = `₹5,000.00`) accompanied by ISO `currency` codes.
5. **Idempotency (`runIdempotentCreate`):** Offline-syncable and duplicate-sensitive creates execute inside `db.runTransaction(...)`, atomically checking and recording `/users/{uid}/_idempotency/{collection_hash}` (SHA-256 of `${collectionName}:${idempotencyKey}`) so client/network retries return the canonical document instead of duplicating rows.

---

## 2. Document Hierarchy Overview

```text
/users/{uid}
  ├── meta/
  │     ├── profile                      # display_name, avatar_url, onboarding_completed
  │     ├── preferences                  # currency, timezone, wake/sleep, enabled_modules, monthly_budget_target_minor
  │     ├── settings                     # theme_mode, compact_mode, date_format, week_starts_on
  │     ├── notification_preferences     # push_enabled, in_app_enabled, quiet_hours, daily_summary, category_settings
  │     ├── ai_preferences               # ai_enabled, preferred_provider, preferred_model_id, allow_insights_on_dashboard
  │     └── nutrition_goals              # daily_calories, daily_protein_g, daily_carbs_g, daily_fat_g
  ├── _idempotency/{keyHash}             # doc_id, collection_name, created_at
  ├── audit_logs/{logId}                 # append-only action trail
  │
  ├── wallets/{walletId}                 # current_balance_minor, opening_balance_minor, currency
  ├── budgets/{budgetId}                 # total_limit_minor, period_type, alert_threshold_pct
  ├── budget_categories/{categoryId}     # budget_id, allocated_minor, color, icon
  ├── transactions/{txId}                # status (planned|reserved|actual|cancelled), amount_minor, wallet_id, budget_id
  ├── recurring_transactions/{recId}     # rrule_text, timezone, amount_minor, next_run_at
  │
  ├── products/{productId}               # name, category, default_unit, is_frequent
  ├── product_prices/{priceId}           # product_id, unit_price_minor, store_name, observed_at
  ├── shopping_lists/{listId}            # list_type, status, estimated_total_minor, actual_total_minor, linked_transaction_id
  ├── shopping_list_items/{itemId}       # shopping_list_id, quantity, unit, estimated_unit_price_minor, actual_unit_price_minor
  │
  ├── tasks/{taskId}                     # priority, status, due_at, rrule_text, timezone, snoozed_until
  ├── routines/{routineId}               # is_template, is_paused, rrule_text, timezone, start_time_local
  ├── routine_items/{itemId}             # routine_id, duration_minutes, sort_order, last_completed_date_local
  ├── reminders/{reminderId}             # category, remind_at, rrule_text, status, snoozed_until
  │
  ├── push_subscriptions/{subId}         # endpoint, p256dh, auth, is_active
  ├── notification_history/{histId}      # deterministic SHA-256 docId from (job_id|dedupe_key) for dedupe
  │
  ├── ai_connections/{connId}            # encrypted_key, key_iv, key_auth_tag, key_last4 (AES-256-GCM)
  ├── ai_conversations/{convId}          # title, provider, model_id
  ├── ai_messages/{msgId}                # conversation_id, role, content, tool_calls, pending_confirmation
  ├── ai_usage_logs/{usageId}            # provider, model_id, action_type, tool_names, tokens, status
  │
  ├── food_items/{foodId}                # serving_size, macros, is_estimated, source_note
  ├── meals/{mealId}                     # meal_slot, planned_date_local, ingredients_json
  ├── meal_entries/{entryId}             # servings, macros, logged_at
  ├── nutrition_logs/{logId}             # daily macro rollup + water_ml
  │
  ├── habits/{habitId}                   # tracking_type, target_value, rrule_text, timezone, is_archived
  ├── habit_logs/{habitId_date}          # deterministic `${habitId}_${log_date_local}` doc ID for daily upsert
  ├── goals/{goalId}                     # category, target_value, current_value, deadline, status
  └── goal_milestones/{milestoneId}      # goal_id, target_value, is_completed, sort_order

/notification_jobs/{jobId}               # Top-level scheduler queue (status, scheduled_for, user_id, dedupe_key)
/_rate_limits/{bucketId}                # Server-only SHA-256 atomic rate-limit counters (requires TTL policy on `expiresAt`)
```

> **Production TTL Requirement (`_rate_limits`):** When running without Upstash Redis (using the Firestore rate-limiter fallback), enable a Firestore **Time-to-Live (TTL) policy** in GCP Console on collection group `_rate_limits` targeting field `expiresAt` (`Timestamp`) so expired counter documents are purged automatically and storage costs remain bounded.

---

## 3. Composite Indexes (`firestore.indexes.json`)

| Collection / Group | Indexed Fields | Purpose |
| --- | --- | --- |
| `notification_jobs` | `status ASC`, `scheduled_for ASC` | Cron dispatcher due-job polling |
| `notification_jobs` | `user_id ASC`, `dedupe_key ASC` | Per-user job deduplication lookups |
| `transactions` | `status ASC`, `occurred_at DESC` | Actual vs. planned ledger timelines |
| `notification_history` | `dismissed_at ASC`, `created_at DESC` | Active in-app notification center queries |

Subcollection single-field sorts (such as `tasks`, `shopping_list_items`, `habit_logs`, `goal_milestones`, `meal_entries`) intentionally avoid multi-field inequality composite index dependencies by leveraging automatic single-field indexes and user-scoped reads.

---

## 4. Finance & Ration Transactional Integrity

- **Planned vs. Reserved vs. Actual:**
  - `actual_spend_minor` aggregates only `type === "expense" && status === "actual"`.
  - `reserved_minor` aggregates `status === "reserved"`.
  - `planned_minor` aggregates `status === "planned"`.
  - `remaining_budget_minor = budget.total_limit_minor - actual_spend_minor`.
- **Atomic Ration Purchase Confirmation (`confirmShoppingListPurchase`):**
  Runs inside `db.runTransaction(...)` (read-before-write compliant):
  1. Checks `/users/{uid}/_idempotency` for `(transactions, idempotency_key)` and existing `linked_transaction_id` on the shopping list; returns existing transaction on replay with zero duplicates.
  2. Updates selected `shopping_list_items` to `"purchased"` with confirmed `actual_unit_price_minor`.
  3. Appends `product_prices` history observations for priced catalog items.
  4. Writes exactly **one** `transactions` document (`type: "expense"`, `status: "actual"`, `source_module: "ration"`, `source_id: listId`).
  5. Adjusts `wallets/{walletId}.current_balance_minor` inside the same Firestore transaction and links `shopping_lists/{listId}.linked_transaction_id`.

---

## 5. Account Deletion & Cascading Cleanup

Firestore does not automatically cascade deletes across nested subcollections when a Firebase Auth account is deleted. Therefore, `deleteUserAccountData(userId)` executes:
1. `db.recursiveDelete(userDoc(db, userId))` to remove `/users/{uid}` and every subcollection document recursively.
2. Batch-deletes matching documents in top-level `/notification_jobs` where `user_id == uid`.
3. Optionally deletes user-scoped files under `receipts/${uid}/` in Firebase Storage when configured.
4. Calls `adminAuth.deleteUser(uid)` to permanently remove the Firebase Authentication identity.

---

## 6. Post-MVP Multi-User / Household Workspaces Migration Path

1. Introduce top-level `/workspaces/{workspaceId}` and `/workspace_members/{workspaceId_uid}` (`role`, `uid`).
2. Update `firestore.rules` with a helper `isWorkspaceMember(workspaceId)` checking `exists(/databases/$(database)/documents/workspace_members/$(workspaceId + '_' + request.auth.uid))`.
3. Move shared domains (`budgets`, `wallets`, `shopping_lists`, `meals`, `tasks`) cleanly under `/workspaces/{workspaceId}/...` while keeping personal credentials (`ai_connections`, `profiles`, `push_subscriptions`) strictly under `/users/{uid}/...`.
