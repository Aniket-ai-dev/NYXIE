# Architecture Specification — Personal Life OS (Antigravity Edition)

## 1. Overview & Product Principles

**NYXIE** (default configurable brand: `"NYXIE"`, centralized in `src/lib/config.ts`) is a responsive, installable Progressive Web App (PWA) built as a **modular monolith** in Next.js App Router. It unifies personal finance, monthly ration & grocery planning, optional nutrition tracking, daily routines & tasks, notifications, habits, personal goals, and an optional BYOK AI assistant.

### Core Architectural Invariants
1. **Manual-First Guarantee:** Every domain feature works 100% deterministically without an AI provider key or network AI access. AI is strictly additive and optional.
2. **Typed Server Firestore Repositories over ORM:** All persisted records run server-side through the Firebase Admin SDK (`firebase-admin`) and typed interfaces in `src/types/database.ts`, alongside strict `firestore.rules` and `storage.rules` enforcing owner isolation for any direct Firebase client access.
3. **Money in Integer Minor Units:** All currency amounts are stored and calculated as safe integer minor units (paise/cents, e.g., `₹5,000.00 = 500000`). Floating-point arithmetic is prohibited for money.
4. **UTC Storage, IANA Display:** Every timestamp is persisted as UTC ISO-8601 (`occurred_at`, `scheduled_for`, `due_at`, `created_at`) and converted to the user's IANA timezone (`Asia/Kolkata` default) only at presentation or local recurrence projection.
5. **Strict Planned vs. Actual Isolation:** Planned transactions and unconfirmed grocery list items never alter actual spend or wallet balances until explicitly confirmed by the user.

---

## 2. Pinned Technology Stack

| Layer | Package | Pinned Version | Rationale |
| --- | --- | --- | --- |
| Core Framework | `next`, `react`, `react-dom` | `16.5.3`, `19.3.1`, `19.3.1` | Next.js App Router (Turbopack) |
| Language & Lint | `typescript`, `eslint`, `eslint-config-next` | `6.0.3`, `10.17.0`, `16.5.3` | `strict: true`; `6.0.3` satisfies `eslint-config-next` peer `<6.1.0` |
| Styling & Icons | `tailwindcss`, `@tailwindcss/postcss`, `lucide-react`, `motion` | `4.3.5`, `4.3.5`, `1.96.0`, `15.0.3` | Tailwind v4 CSS-first `@theme` tokens; shadcn/ui compatible |
| Forms & Validation | `react-hook-form`, `@hookform/resolvers`, `zod` | `7.94.0`, `7.0.29`, `4.6.7` | End-to-end typed schema validation |
| Dates, Recurrence, Charts | `date-fns`, `date-fns-tz`, `rrule`, `recharts` | `4.4.0`, `3.2.0`, `2.8.1`, `3.11.3` | RFC 5545 recurrence + DST-safe TZ + editorial charts |
| Data, Auth & Storage | `firebase`, `firebase-admin` | `13.5.1`, `14.7.0` | Firebase Auth (HTTP-only session cookies), Cloud Firestore, optional Firebase Storage |
| Offline & Push | `dexie`, `web-push` | `4.4.7`, `4.0.0` | IndexedDB sync queue + VAPID Web Push |
| Optional AI (BYOK) | `ai`, `@ai-sdk/react`, `@ai-sdk/openai`, `@ai-sdk/google`, `@ai-sdk/anthropic` | `7.1.20`, `4.0.216`, `4.0.144`, `4.0.149`, `4.0.128` | Provider-agnostic tool calling + streaming |
| Testing | `vitest`, `@testing-library/react`, `jsdom`, `@playwright/test`, `@firebase/rules-unit-testing` | `5.1.2`, `16.3.3`, `26.1.0`, `1.66.1`, `6.0.0` | Unit, integration, component, Emulator rules, and E2E suites (`engines.node >=24.12.0` required by `@firebase/*` and `@firebase/rules-unit-testing`) |

---

## 3. Directory Structure

```text
src/
  app/
    (public)/                # Landing page, offline fallback
    (auth)/                  # Sign-up, login, password reset/update
    (onboarding)/            # Skippable onboarding wizard
    (dashboard)/             # Authenticated app shell (dashboard + all module screens)
    api/                     # Idempotent Route Handlers (/api/*) & /api/cron/notifications
  components/
    ui/                      # Accessible shadcn-style primitives
    layout/                  # AppShell, DesktopSidebar, MobileNav, TopHeader, ContextPanel
    dashboard/               # Home widgets & quick actions
    charts/                  # Recharts editorial visualizations
    forms/                   # Domain forms using RHF + Zod
    pwa/                     # Service worker registration, install prompt, offline sync bar
  modules/
    finance/                 # Wallets, budgets, transactions, recurring bills, receipts
    ration/                  # Products, price history, shopping lists, atomic purchase confirmation
    nutrition/               # Foods, meals, daily logs, goals, grocery transfer
    routine/                 # Tasks, routines, RFC 5545 RRULE engine, calendar, reminders
    habits/                  # Boolean/numeric/duration habits, streaks, logs
    goals/                   # Goals, milestones, progress history
    notifications/           # Notification jobs, quiet hours, deduplication, Web Push
    ai/                      # Provider factory, 69 structured tool schemas, local parser, confirmation guardrails
  services/
    database/                # Identity repository & local dev/test harness adapter
    auth/                    # Session cookie helpers (`getAuthenticatedUser`) & server actions
    ai/                      # Conversation & usage log persistence
  hooks/                     # Client hooks (online/offline status, sync trigger, timezone)
  lib/
    config.ts                # Single source of truth for app name, theme, metadata, defaults
    env.ts                   # Validated public vs. server Firebase/security env config
    constants.ts             # Cookie names & shared constants
    crypto/encryption.ts     # AES-256-GCM BYOK encryption/decryption
    firebase/                # Firebase Admin SDK, Client SDK, Identity Toolkit REST, Firestore helpers
    offline/                 # Dexie.js schema + idempotent /api/* sync queue
    security/                # Rate limit, CSRF origin check, audit logs, input sanitization
    date.ts                  # UTC <-> IANA timezone conversion utilities
    money.ts                 # Integer minor-unit math & currency formatting
  types/                     # Shared TypeScript document interfaces
  styles/                    # Tailwind v4 globals.css with theme tokens
firestore.rules              # Owner-scoped Cloud Firestore Security Rules & default deny
storage.rules                # Owner-scoped Firebase Storage receipt rules & default deny
firestore.indexes.json       # Composite Firestore indexes
public/
  icons/                     # 192x192, 512x512, maskable PWA icons
  images/                    # Curated editorial textures/backgrounds
  manifest.json              # Web App Manifest
  sw.js                      # First-party Service Worker (Turbopack-safe)
tests/
  unit/
  integration/
  e2e/
docs/
  ARCHITECTURE.md
  DATABASE.md
  SECURITY.md
  DEVELOPMENT_PROGRESS.md
```

---

## 4. API Mutation Boundary (`/api/*` vs. Server Actions)

| Mechanism | Allowed Use Cases | Why |
| --- | --- | --- |
| **Route Handlers (`/api/*`)** | All offline-syncable and duplicate-sensitive mutations: transactions, wallets, budgets, ration products/lists/items, purchase confirmation, tasks, routines, reminders, habit logs, goal milestones, nutrition entries, notification read/snooze, AI chat & confirmed AI actions, cron notification dispatch, data export. | Accepts `Idempotency-Key` header, serialized cleanly by the Dexie.js offline queue on reconnect, returns deterministic JSON status codes (`200`, `201`, `409`, `422`), and prevents duplicate writes via atomic Firestore transactions on `_idempotency`. |
| **Next.js Server Actions** | Strictly online-only UI/account operations: sign-up, login, password reset, sign out, account deletion, onboarding submission, profile/preferences/settings saves, notification preference toggles, BYOK AI key create/validate/rotate/delete. | Never queued offline; keeps sensitive Firebase session cookies and BYOK key submissions strictly inside online server POST invocations without exposing tokens or secrets to IndexedDB. |

---

## 5. Offline-First & Synchronization Design

1. **App Shell & Caching (`public/sw.js`):** First-party Service Worker (chosen over webpack-dependent `@serwist/next` for zero-friction compatibility with Next.js 16 Turbopack) caches static Next assets, manifest/icons, and `/offline` fallback page, plus handles `push` and `notificationclick` Web Push events.
2. **IndexedDB (`src/lib/offline/db.ts` via Dexie.js):** Stores `syncQueue` items (`id`, `idempotencyKey`, `endpoint`, `method`, `payload`, `entityType`, `localTempId`, `status`, `retryCount`, `lastError`, `createdAt`) and non-sensitive draft views (`draftTasks`, `draftShoppingItems`, `draftTransactions`). **Sensitive secrets (API keys, auth tokens) are never persisted in IndexedDB or `localStorage`.**
3. **Sync Replay (`src/lib/offline/sync-engine.ts`):** When `navigator.onLine` turns `true` or the user triggers Sync:
   - Iterates pending `syncQueue` entries in FIFO order.
   - Sends HTTP request to `/api/*` with header `Idempotency-Key: <uuid>`.
   - On `200`/`201`: removes item from queue and refreshes state.
   - On `409` / `422`: marks item `conflict` / `failed` and surfaces actionable feedback in the UI sync banner.
   - On network / `5xx`: increments `retryCount` and backs off exponentially.

---

## 6. Design System & Performance Architecture

- **Theme Tokens (`src/styles/globals.css`):** Light-first editorial palette using CSS custom properties:
  - `--color-brand-primary: #F4D738` (Neo-Brutalist Lemon Yellow; dark ink `#111111`, warm cream canvas `#FAF6EE`)
  - `--color-brand-coral: #E45B3F`
  - `--color-brand-peach: #F49A72`
  - `--color-surface-cream: #F5E8DC`
  - `--color-surface-canvas: #F8F4EF`
  - `--color-ink: #292526`
  - `--color-accent-gold: #D6A15F`
  - `--color-accent-olive: #8C9279`
- **Glassmorphism GPU Rule:** `backdrop-filter: blur(...)` (`backdrop-blur`) is **strictly restricted** to fixed top headers, floating navigation pills, and modal/sheet overlays. Scrollable feeds, transaction lists, and dashboard card grids use semi-opaque warm tinted gradients and crisp `1px` borders without `backdrop-blur` to maintain 60fps scrolling on mid-range Android devices.

---

## 7. Free-First Cost & Hosting Separation

| Category | Component | Cost / Limit Notes |
| --- | --- | --- |
| **Free Open-Source Libraries** | Next.js, React, Tailwind CSS, shadcn/ui, Lucide, Motion, RHF, Zod, Recharts, date-fns, rrule, Dexie, web-push, Vercel AI SDK, Vitest, Playwright | `$0` (MIT / Apache-2.0 / BSD) |
| **Free-Tier Hosting & Database (Default)** | **Vercel Hobby** (or Cloudflare Pages/Workers) + **Firebase Spark Plan** (Auth 50k MAU + Cloud Firestore 1 GiB storage, 50k reads/20k writes/20k deletes daily) + **Cloudflare Workers Cron Triggers** calling `/api/cron/notifications` | `$0/mo` with zero billing card required. Unlike Supabase Free, Firebase Spark projects do not auto-pause after 7 days of inactivity. |
| **Optional Receipt Cloud Storage** | **Firebase Storage** (or Cloud R2 / external object store) | Newer Firebase projects may require Blaze pay-as-you-go billing to activate Storage buckets; receipt uploads omit cloud storage cleanly when `FIREBASE_STORAGE_BUCKET` is unset. |
| **Optional User-Paid Costs** | BYOK AI API usage (OpenAI, Google Gemini, Anthropic) | User-supplied keys only; `$0` if AI is disabled or unused. |
| **Optional Infrastructure Upgrades** | Custom domain, Vercel Pro, Firebase Blaze (removes Spark daily read/write caps and unlocks Cloud Functions / Storage) | Only needed when exceeding Spark quotas. |
