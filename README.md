# NYXIE — Your Daily Life Stack

**NYXIE** is a manual-first, offline-ready **Everyday Life & Household Operating System** built as a Progressive Web App (PWA). It replaces fragmented spreadsheets, note apps, expense trackers, to-do lists, habit trackers, and chat threads with one calm, connected Neo-Brutalist workspace.

> **One app replaces five:** Personal Finance (`*_minor` integer precision) · Monthly Ration & Groceries · Daily Timezone-Locked Routines & Tasks · Habits & Goals · Optional Nutrition · Built-In Paragraph Schedule Parser + Optional BYOK AI

[Explore `/demo` Architecture](#how-nyxie-works) · [App Comparison](#how-nyxie-compares-to-other-apps) · [Tech Stack](#technology-stack) · [How to Use](#how-to-use-nyxie) · [Developer Quickstart](#developer-setup--deployment)

---

## Table of Contents

1. [Why NYXIE Exists](#why-nyxie-exists)
2. [How NYXIE Compares to Other Apps](#how-nyxie-compares-to-other-apps)
3. [Why NYXIE Is Better](#why-nyxie-is-better)
4. [How NYXIE Works](#how-nyxie-works)
5. [Technology Stack](#technology-stack)
6. [How to Use NYXIE](#how-to-use-nyxie)
7. [Developer Setup & Deployment](#developer-setup--deployment)
8. [Free-Tier vs. Optional Cost Breakdown](#free-tier-vs-optional-cost-breakdown)
9. [Verification & Testing](#verification--testing)
10. [Further Documentation](#further-documentation)

---

## Why NYXIE Exists

Most people run their day across five disconnected tools: a banking or expense app for money, a notes app for groceries, a calendar/to-do app for deadlines, a habit app for streaks, and an AI chat window that forgets everything once the conversation scrolls away.

**NYXIE unifies everyday household and personal execution into one system of record**:
- **Manual-first guarantee:** Every core feature works deterministically with **zero AI key required**.
- **Connected real-world guardrails:** Planned grocery lists and planned expenses never touch your actual bank balance until you explicitly confirm purchase.
- **Built for daily reliability:** Offline-capable via IndexedDB + Service Worker, locked to your IANA timezone across Daylight Saving Time (DST) transitions, and exportable as structured JSON anytime.

---

## How NYXIE Compares to Other Apps

| Capability | **NYXIE** | **Gemini / ChatGPT / Claude** | **Notion** | **Todoist / TickTick** | **YNAB / Expense Trackers** | **Google Keep / Apple Notes** |
| --- | --- | --- | --- | --- | --- | --- |
| **Unified Money + Groceries + Schedule + Habits** | Built-in & natively connected | Chat text only; forgets across threads | Requires building & maintaining complex templates | Tasks/habits only; no finance or ration ledger | Finance only; no routines, rations, or habits | Unstructured checklists & notes |
| **Connected Meal → Ration → Finance Flow** | One-click meal ingredients → shopping list → atomic checkout expense | Text suggestions only | Manual database formulas | Not supported | Not supported | Not supported |
| **Exact Minor-Unit Money Math** | Integer `*_minor` storage (`paise`/`cents`) — zero float drift | Prone to LLM arithmetic/rounding drift | Floating-point table formulas | Not supported | Yes (finance-only) | Not supported |
| **Planned vs. Actual Budget Guard** | Planned & reserved items excluded from actual spend until confirmed | No stateful enforcement | Manual status filters | Not supported | Varies by app | Not supported |
| **Timezone-Locked RFC 5545 Routines** | 434+ IANA zones, DST-safe wall-clock projection | Can trigger separate OS alarms, no multi-step tracking | Basic reminders | Recurring tasks | Bill reminders only | Basic time reminders |
| **Offline Writes & Safe Sync** | IndexedDB `syncQueue` + `Idempotency-Key` replay, zero secrets cached | Requires internet & cloud API | Limited offline caching | Good offline tasks | Usually online-first | Good offline notes |
| **AI Privacy, Cost & Control** | Free built-in local parser + optional BYOK (`AES-256-GCM`) with Preview & `Undo All` | Vendor cloud lock-in; subscription or per-prompt limits | Paid AI add-on | Paid tiers for AI | No AI schedule builder | No workflow execution |
| **Data Portability & Wipe** | One-click JSON export (secrets redacted) + full workspace wipe | Platform export only | Markdown/CSV export | CSV export | CSV export | Takeout export |

---

## Why NYXIE Is Better

### 1. Connected App-to-App Workflows (Not Dead Silos)
- **Nutrition → Ration:** Add ingredients from planned meals in `MealPlannerClient.tsx` (`src/app/(dashboard)/nutrition/planner/MealPlannerClient.tsx`) straight into your shopping list without touching your budget.
- **Ration → Finance:** Track staple unit prices across stores, check off items in the aisle, and tap **Confirm Purchase** to atomically mark items purchased, record price history, update your chosen wallet, and log **one** actual Finance transaction.
- **Tasks + Routines + Bills + Reminders → Unified Timeline:** Everything converges into one `Card | Block | Table` schedule view with a live `Days : Hours : Mins` Hero Countdown for your highest-priority item.

### 2. Why Not Just Use Gemini or Any LLM?
Even when phone assistants like Gemini can trigger your Clock app to set an alarm or drop text into Notes, they connect **Voice → Separate Apps**—they do **not** connect **App → App**:
- An OS alarm wakes you up, then stops; it doesn't track ordered morning routine checklists, habit streaks, or milestone progress bars.
- Dropping *"Buy 5 kg rice"* into a notes app doesn't look up historical prices, protect your monthly budget until checkout, or update your wallet balance when you pay.
- **NYXIE** gives you a persistent, relational workspace **and** includes a zero-cost deterministic **Local Paragraph Parser** (`src/modules/ai/local-parser.ts`) that turns a plain paragraph about your day into structured routines, tasks, reminders, habits, goals, meals, groceries, and expenses—plus optional **BYOK AI** (Google Gemini, OpenAI, or Anthropic) with explicit **Preview** and **Undo All**.

### 3. Integer-Exact Monetary Precision
All monetary values are stored and summed as integers in minor units (`*_minor`, e.g., `₹5,000.00 = 500000`), eliminating JavaScript floating-point rounding bugs (`0.1 + 0.2 !== 0.3`).

### 4. Global Timezone & Theme Completeness
- **434+ IANA Timezones:** Search by city, region, alias (`IST`, `India`, `EST`), or UTC offset (`UTC+05:30`, `UTC+05:45`), or click **Detect** for browser timezone detection across Settings, Onboarding, and Notification Preferences.
- **3 Working Neo-Brutalist Themes:** Instant switching and persistent styling across **Neo-Brutalist Cream (`light`)**, **Neo-Brutalist Dark (`dark`)**, and **High Contrast (`high_contrast`)** with proper `color-scheme` support for native date/time inputs and select menus.

### 5. Security, Privacy & Zero Lock-In
- **BYOK Vault:** User API keys are encrypted server-side with **AES-256-GCM** (`ENCRYPTION_KEY`) using a fresh 12-byte IV per record and are never returned to the browser or stored in IndexedDB/`localStorage`.
- **AI Tool Guardrails:** Every AI tool validates arguments with Zod and binds `userId` strictly from the verified HTTP-only server session (`__session`)—never from model arguments.
- **Full Ownership:** Export your entire workspace as JSON (`GET /api/export`, with encrypted AI secrets redacted) or clear/delete all data anytime from Profile.

---

## How NYXIE Works

### System Architecture

```mermaid
flowchart TB
  UI["Next.js 16 App Router UI + PWA<br/>(Light / Dark / High-Contrast · 434+ IANA Timezones)"]
  IDB["IndexedDB Offline Queue (Dexie)<br/>Non-sensitive drafts + Idempotency-Key"]
  SW["First-Party Service Worker (public/sw.js)<br/>Offline shell (/offline) + Web Push"]

  UI -->|Online writes & reads| API["Route Handlers (/api/*)<br/>CSRF · Rate Limit · Idempotency"]
  UI -->|Auth, Settings, Onboarding, BYOK Keys| SA["Server Actions<br/>Online-only · HTTP-only Session Cookies"]
  UI -->|When offline| IDB
  IDB -->|Auto-replay on reconnect| API
  SW -.-> UI

  API --> AUTH["Session Guard (getAuthenticatedUser)"]
  SA --> AUTH

  AUTH --> DB["Cloud Firestore (/users/{uid}/...)<br/>or Local Dev Harness (.tmp/lifeos-harness.json)"]
  AUTH --> VAULT["AES-256-GCM Key Vault<br/>Server-side decryption only"]
  API --> PARSER["Built-In Local Schedule Parser<br/>Zero API cost"]
  VAULT --> LLM["Optional BYOK AI Providers<br/>Google Gemini · OpenAI · Anthropic"]
  DB --> CRON["Cron Dispatcher (/api/cron/notifications)<br/>Quiet Hours + Dedupe + Web Push"]
```

### Core Data & Execution Mechanics
1. **Strict Mutation Boundary:**
   - **Route Handlers (`/api/*`)** handle all offline-syncable and duplicate-sensitive mutations (`transactions`, `wallets`, `budgets`, `ration`, `tasks`, `routines`, `reminders`, `habits`, `goals`, `nutrition`, `ai/chat`, `confirm-action`, `undo-action`). Every create executes inside a transaction checking `_idempotency/{keyHash}` so network retries or offline sync replays never create duplicate records.
   - **Server Actions** handle strictly online-only security & preference mutations (`signUpAction`, `signInAction`, `saveOnboardingAction`, `updateSettingsAction`, `saveNotificationPreferencesAction`, `saveAiConnectionAction`, `clearAllUserDataAction`, `deleteAccountAction`).
2. **UTC Storage, Local Wall-Clock Projection:**
   - Timestamps are persisted as UTC ISO-8601 strings and projected into your IANA timezone via `date-fns-tz`.
   - Recurring routines anchor to local wall-clock time using `rrule` (`toFloatingWallClockDate`), preventing 1-hour shifts across Daylight Saving Time transitions.
3. **Notification Scheduler & Quiet Hours:**
   - Scheduled alerts enqueue into `/notification_jobs`. A minute-level cron endpoint (`POST /api/cron/notifications` guarded by `x-cron-secret`) checks quiet hours (`quiet_start_local` – `quiet_end_local`), defers overnight pings until quiet exit UTC, deduplicates history entries by deterministic SHA-256 IDs, and dispatches VAPID Web Push notifications.

---

## Technology Stack

Every dependency below reflects the exact pinned versions in [`package.json`](package.json):

| Layer | Technologies & Packages | Purpose |
| --- | --- | --- |
| **Framework & Language** | `next` (`16.5.3` Turbopack), `react` (`19.3.1`), `react-dom` (`19.3.1`), `typescript` (`6.0.3`) | App Router RSC/SSR, Server Actions, Route Handlers, strict type safety |
| **UI, Styling & Motion** | `tailwindcss` (`4.3.5`), `@tailwindcss/postcss` (`4.3.5`), `@fontsource-variable/inter`, `lucide-react` (`1.96.0`), `motion` (`15.0.3`), `recharts` (`3.11.3`), `clsx` (`2.1.1`), `tailwind-merge` (`3.7.3`) | Neo-Brutalist theme token system (`light` / `dark` / `high_contrast`), animations, spending charts |
| **Forms & Validation** | `react-hook-form` (`7.94.0`), `@hookform/resolvers` (`7.0.29`), `zod` (`4.6.7`) | Client + server schema validation across every API and form |
| **Dates & Recurrence** | `date-fns` (`4.4.0`), `date-fns-tz` (`3.2.0`), `rrule` (`2.8.1`) | UTC ↔ IANA timezone math (434+ zones) & RFC 5545 recurrence |
| **Backend, Auth & DB** | `firebase` (`13.5.1`), `firebase-admin` (`14.7.0`) | Firebase Auth (Email/Password + Google OAuth), HTTP-only session cookies, Cloud Firestore, optional Storage, plus local JSON dev harness |
| **Offline & Notifications** | `dexie` (`4.4.7`), `web-push` (`4.0.0`), first-party `public/sw.js` | IndexedDB offline mutation queue + VAPID Web Push |
| **Optional BYOK AI** | `ai` (`7.1.20`), `@ai-sdk/react` (`4.0.216`), `@ai-sdk/google` (`4.0.149`), `@ai-sdk/openai` (`4.0.144`), `@ai-sdk/anthropic` (`4.0.128`) | Provider-agnostic structured tool calling + streaming |
| **Testing & Quality** | `vitest` (`5.1.2`), `@testing-library/react` (`16.3.3`), `@testing-library/jest-dom` (`8.0.0`), `jsdom` (`^26.1.0`), `@playwright/test` (`1.66.1`), `eslint` (`9.39.5`), `eslint-config-next` (`16.5.3`) | Unit, API integration, component, and Desktop/Mobile E2E testing |

---

## How to Use NYXIE

### 1. Try Immediately Without Signing Up (`/demo`)
Open **`/demo`** to step through the **10-feature Interactive Zoom Walkthrough**. You can log sample expenses, confirm a monthly ration checkout into Finance, toggle routine steps, simulate going offline and syncing back online, and test the AI confirmation gate—all in a resettable sandbox.

### 2. Sign Up & Onboard (`/signup`, `/onboarding`)
- Create an account with **Email & Password** or **Continue with Google**.
- Set your display name, default currency (`INR`, `USD`, `EUR`, `GBP`, `AED`, `SGD`), searchable **IANA Timezone** (with one-click **Detect**), optional monthly budget target, wake/sleep schedule, and active modules (or skip onboarding and configure later).
- On first login, the non-blocking **NYXIE Mascot Walkthrough** guides you across each enabled module (replayable anytime via **Guide** / **Interactive Guide**).

### 3. Daily Command Center (`/dashboard` & `/calendar`)
- **7-Day Week Strip:** Jump across days to inspect dot-marked schedules.
- **Hero Countdown Card:** Automatically highlights your top priority task, reminder, routine, or goal with a live `Days : Hours : Mins` timer and direct completion button.
- **Unified Timeline:** Switch between **Card**, **Block**, and **Table** layouts, filter by `ALL | TASKS | ROUTINES | BILLS | REMINDERS` or color tag, and quick-add tasks inline.

### 4. Personal Finance & Monthly Ration (`/finance` & `/ration`)
1. Add wallets (Bank, UPI, Cash, Card, Savings) and monthly/custom budgets under **`/finance`** and **`/finance/budgets`**.
2. Log transactions as **Actual**, **Planned**, or **Reserved** under **`/finance/transactions/new`** (with optional receipt upload). Only **Actual** transactions affect wallet balances and budget limits.
3. Build staple items and historical prices in **`/ration/products`**, create monthly or reusable template lists in **`/ration/lists`**, check items into your cart while shopping, and tap **Confirm Purchase** (`/ration/lists/[id]/confirm`) to reconcile actual prices into one Finance expense.

### 5. Routines, Tasks, Habits, Goals & Nutrition
- **`/routines`:** Create timezone-locked daily/weekly routines with ordered timed steps.
- **`/tasks` & `/reminders`:** Manage prioritized deadlines, subtasks, snoozes, and recurring reminders.
- **`/habits` & `/goals`:** Track daily boolean, numeric, or duration streaks alongside measurable milestones.
- **`/nutrition`:** Optional calorie/macro targets, food log, and weekly **Meal Planner** that exports missing ingredients straight to your shopping list.

### 6. Paragraph Schedule Builder & Optional AI (`/assistant` & `/settings/ai`)
- Paste a natural-language paragraph (e.g., wake/sleep times, routines, tasks, meals, groceries, budgets, expenses) into **`/assistant`** and run **Build & Apply Schedule**.
- Works **100% free in Manual Mode** via the built-in local parser, or connect your own **Google Gemini / OpenAI / Anthropic** key in **`/settings/ai`**. Toggle between **Auto-Apply (with Undo)** and **Preview First**, and revert individual changes or **Undo All** anytime.

### 7. Themes, Timezones, Notifications & Data Control
- **`/settings`:** Switch between **Neo-Brutalist Cream (`light`)**, **Neo-Brutalist Dark (`dark`)**, and **High Contrast (`high_contrast`)** with live preview, select any of **434+ IANA timezones**, and toggle modules.
- **`/notifications`:** Manage in-app inbox alerts, quiet hours, daily morning summary time, category toggles, and browser Web Push.
  - *iOS / iPadOS note:* Requires iOS 16.4+ and installing NYXIE via Safari **Share → Add to Home Screen** before enabling Web Push. Browser PWAs cannot guarantee native OS alarm-clock wakeups under aggressive battery-saver policies.
- **`/profile`:** Download a full JSON backup (`/api/export`), clear all saved workspace data while staying signed in (confirm with `CLEAR`), or permanently delete your account (confirm with `DELETE`).

---

## Developer Setup & Deployment

### Option A: Zero-Config Local Development (No Firebase Required)
When Firebase credentials are omitted in development, NYXIE automatically uses its local JSON persistence harness (`.tmp/lifeos-harness.json`), letting you test every screen, API, and workflow immediately:

```bash
git clone https://github.com/Aniket-ai-dev/NYXIE.git
cd NYXIE
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Option B: Production Setup (Firebase Spark + Vercel / Cron)

1. **Configure `.env.local` from [`.env.example`](.env.example):**
   - Set `NEXT_PUBLIC_APP_NAME="NYXIE"`, `NEXT_PUBLIC_APP_SHORT_NAME="NYXIE"`, and `NEXT_PUBLIC_APP_URL`.
   - Generate a 32-byte hex `ENCRYPTION_KEY` and `CRON_SECRET`:
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - Optional Web Push VAPID keys:
     ```bash
     npx web-push generate-vapid-keys
     ```
2. **Create a Firebase Project (Spark Free Tier):**
   - Enable **Authentication → Email/Password** (and **Google** if desired).
   - Create a **Cloud Firestore** database in production mode and deploy rules & indexes:
     ```bash
     npx firebase-tools login
     npx firebase-tools use <YOUR_FIREBASE_PROJECT_ID>
     npx firebase-tools deploy --only firestore:rules,firestore:indexes
     ```
     *(If Firebase Storage is enabled for receipt uploads, also deploy `storage.rules` and set `FIREBASE_STORAGE_BUCKET`. When unset on Spark, receipt uploads fall back cleanly in local dev.)*
   - Add `NEXT_PUBLIC_FIREBASE_*` and Service Account (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`) credentials to `.env.local` and your host's environment variables.
3. **Schedule Background Notifications:**
   - Configure a free **Cloudflare Workers Cron Trigger** (`* * * * *`) sending `POST https://<your-domain>/api/cron/notifications` with header `x-cron-secret: <CRON_SECRET>`.

---

## Free-Tier vs. Optional Cost Breakdown

| Category | Components | Cost Notes |
| --- | --- | --- |
| **Open-Source Stack** | Next.js, React, Tailwind CSS, Lucide, Motion, RHF, Zod, Recharts, `date-fns`, `rrule`, Dexie, `web-push`, Firebase SDKs, Vercel AI SDK, Vitest, Playwright | **$0** |
| **Free Hosting & Database** | Vercel Hobby + Firebase Spark (Auth 50k MAU; Firestore 1 GiB storage, 50k reads / 20k writes daily; never auto-pauses on inactivity) + Cloudflare Workers Cron | **$0/mo** within free quotas |
| **Optional User-Paid Costs** | Personal OpenAI / Google Gemini / Anthropic BYOK API usage (only if AI is enabled with your key), custom domain, or Firebase Blaze / Vercel Pro if scaling beyond free quotas | **$0** by default |

---

## Verification & Testing

Run the full validation suite locally:

```bash
npm run typecheck   # Strict TypeScript compilation (tsc --noEmit)
npm run lint        # ESLint + Next.js + React purity & accessibility checks
npm run test:unit   # Vitest unit & integration tests (26 files, 75 tests)
npm run build       # Production Next.js Turbopack build
npm run test:e2e    # Playwright E2E across desktop (1280x800) & mobile (375x812)
```

---

## Further Documentation

- [Architecture Specification](docs/ARCHITECTURE.md)
- [Database & Firestore Schema](docs/DATABASE.md)
- [Security & Privacy Model](docs/SECURITY.md)
- [Development Progress](docs/DEVELOPMENT_PROGRESS.md)
