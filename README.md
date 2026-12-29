<p align="center">
  <img src="docs/images/nyxie-mascot.png" alt="NYXIE Mascot waving from portal" width="230" />
</p>

<h1 align="center">NYXIE — Your Daily Life Stack</h1>

<p align="center">
  <strong>A manual-first, offline-ready Everyday Life & Household Operating System built as a Neo-Brutalist PWA.</strong><br/>
  Personal Finance (<code>*_minor</code> integer precision) · Monthly Ration & Groceries · Timezone-Locked Routines & Tasks · Habits & Goals · Optional Nutrition · Built-In Paragraph Schedule Parser + Optional BYOK AI
</p>

<p align="center">
  <a href="#feature-by-feature-showcase">Feature Showcase</a> ·
  <a href="#how-nyxie-compares-to-other-apps">App Comparison</a> ·
  <a href="#why-nyxie-is-better">Why NYXIE</a> ·
  <a href="#how-nyxie-works">Architecture</a> ·
  <a href="#technology-stack">Tech Stack</a> ·
  <a href="#how-to-use-nyxie">How to Use</a> ·
  <a href="#developer-setup--deployment">Developer Setup</a>
</p>

---

## Table of Contents

1. [Why NYXIE Exists](#why-nyxie-exists)
2. [Feature-by-Feature Showcase](#feature-by-feature-showcase)
3. [How NYXIE Compares to Other Apps](#how-nyxie-compares-to-other-apps)
4. [Why NYXIE Is Better](#why-nyxie-is-better)
5. [How NYXIE Works](#how-nyxie-works)
6. [Technology Stack](#technology-stack)
7. [How to Use NYXIE](#how-to-use-nyxie)
8. [Developer Setup & Deployment](#developer-setup--deployment)
9. [Free-Tier vs. Optional Cost Breakdown](#free-tier-vs-optional-cost-breakdown)
10. [Verification & Testing](#verification--testing)
11. [Further Documentation](#further-documentation)

---

## Why NYXIE Exists

Most people run their day across five disconnected tools: a banking or expense app for money, a notes app for groceries, a calendar/to-do app for deadlines, a habit app for streaks, and an AI chat window that forgets everything once the conversation scrolls away.

**NYXIE unifies everyday household and personal execution into one system of record**:
- **Manual-first guarantee:** Every core feature works deterministically with **zero AI key required**.
- **Connected real-world guardrails:** Planned grocery lists and planned expenses never touch your actual bank balance until you explicitly confirm purchase.
- **Built for daily reliability:** Offline-capable via IndexedDB + Service Worker, locked to your IANA timezone across Daylight Saving Time (DST) transitions, and exportable as structured JSON anytime.

---

## Feature-by-Feature Showcase

Every module below was captured directly from the live **NYXIE** workspace running on Next.js 16.

### 1. Entry Experience, Interactive `/demo`, Onboarding & Mascot Tour

- **Single-Screen Hero (`/`):** Launches straight into a calm Neo-Brutalist canvas starring the **NYXIE Portal Mascot**, positioning copy, and one-click paths to sign up free or try the no-login `/demo`.

<p align="center">
  <img src="docs/images/01-landing.png" alt="NYXIE Landing Hero Page" width="960" />
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/02-demo-walkthrough.png" alt="Interactive 10-Step Demo Walkthrough" width="100%" />
      <br />
      <strong>10-Step Zero-Signup Sandbox (<code>/demo</code>)</strong><br />
      Explore every workflow in 60 seconds—switch between Overview, Countdown, Timeline, Finance, Ration checkout, Routines, Habits & Goals, Nutrition, AI Confirmation Gate, and Offline Sync simulation with zero account required.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/03-onboarding.png" alt="NYXIE Onboarding and Module Setup" width="100%" />
      <br />
      <strong>Tailored Onboarding (<code>/onboarding</code>)</strong><br />
      Set your display name, default currency (<code>INR</code>, <code>USD</code>, <code>EUR</code>, <code>GBP</code>, <code>AED</code>, <code>SGD</code>), searchable <strong>434+ IANA timezone</strong> (with one-click <strong>Detect</strong>), monthly budget target, wake/sleep schedule, and active modules.
    </td>
  </tr>
</table>

- **Interactive Mascot Walkthrough (`NyxeCoachMascot`):** Greets first-time users directly over the dashboard workspace and can be replayed anytime via the top-bar **Guide** button to tour enabled modules step by step.

<p align="center">
  <img src="docs/images/03-mascot-walkthrough.png" alt="Welcome to NYXIE Mascot Walkthrough Overlay" width="960" />
</p>

---

### 2. Daily Command Center (`/dashboard`) & Unified Calendar (`/calendar`)

- **Daily Command Center (`/dashboard`):** Combines a 7-day Week Strip calendar, a live **Hero Countdown Card** (`Days : Hours : Mins` ticking to your highest-priority obligation with inline completion note), Budget & Ration pulse metrics, the **Urgent & Today** priority queue, a filterable **Unified Timeline** (`Card | Block | Table` views, `Simple` toggle, `ALL | TASKS | ROUTINES | BILLS | REMINDERS`, color tags, quick-add, export), and a bottom **Analytics Strip** (Task Statistics radial gauge, `NYXIE Mix` bubbles, and 4-week activity bars).

<p align="center">
  <img src="docs/images/04-dashboard-command-center.png" alt="NYXIE Daily Command Center Dashboard" width="960" />
</p>

- **Unified Calendar (`/calendar`):** Projects all tasks, RFC 5545 routines, bills, and reminders into your chosen IANA timezone across full month and day agendas.

<p align="center">
  <img src="docs/images/05-calendar.png" alt="NYXIE Monthly Calendar Grid" width="960" />
</p>

---

### 3. Personal Finance, Budgets & Ledger (`/finance`)

- **Personal Finance Overview (`/finance`):** Tracks wallets (`Bank`, `UPI`, `Cash`, `Card`, `Savings`), integer minor-unit totals (`*_minor` in paise/cents), **Actual Spend** vs. **Actual Income** vs. **Planned & Reserved** separation, actual spending bar charts by category, and the full transaction ledger—including automatic `Ration:` entries from grocery checkouts.

<p align="center">
  <img src="docs/images/06-finance-overview.png" alt="NYXIE Personal Finance Overview" width="960" />
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/07-finance-budgets.png" alt="NYXIE Budgets Management" width="100%" />
      <br />
      <strong>Monthly & Custom Budgets (<code>/finance/budgets</code>)</strong><br />
      Set period limits, category allocations, and alert thresholds (<code>80%</code> default). Planned commitments stay tracked beside Actual Spend without causing false overspend alerts.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/08-finance-new-tx.png" alt="NYXIE New Transaction Form with Receipt Attachment" width="100%" />
      <br />
      <strong>Transactions & Receipts (<code>/finance/transactions/new</code>)</strong><br />
      Record income, expenses, or transfers as <code>Actual</code>, <code>Planned</code>, or <code>Reserved</code>, bind to any wallet and budget, and attach receipts (<code>PNG/JPG/WEBP/PDF</code> up to 5 MB).
    </td>
  </tr>
</table>
/pla
---

### 4. Monthly Ration, Price History & Atomic Checkout (`/ration`)

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/09-ration-hub.png" alt="NYXIE Ration and Grocery Planner Overview" width="100%" />
      <br />
      <strong>Ration & Grocery Planner (<code>/ration</code>)</strong><br />
      Keep planned grocery estimates isolated from Finance budgets until checkout, manage monthly/weekly lists and reusable templates, and review confirmed ration spending.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/09c-ration-products.png" alt="NYXIE Staple Product Catalogue and Price History" width="100%" />
      <br />
      <strong>Product Catalogue & Price Memory (<code>/ration/products</code>)</strong><br />
      Maintain household staples with default quantities, units (<code>kg</code>, <code>litre</code>, <code>packet</code>, <code>dozen</code>), and store references; automatically logs Latest, Min/Max, and Average unit prices on checkout.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/09b-ration-list-detail.png" alt="NYXIE Shopping List Checklist and Cart Toggles" width="100%" />
      <br />
      <strong>Interactive Aisle Checklist (<code>/ration/lists/[id]</code>)</strong><br />
      Quick-pick staples from the Catalogue or add custom items, monitor live estimated totals, and check off items <code>in cart</code> while shopping offline or online.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/10-ration-checkout.png" alt="NYXIE Atomic Confirm Purchase Checkout" width="100%" />
      <br />
      <strong>Atomic Purchase Confirmation (<code>/ration/lists/[id]/confirm</code>)</strong><br />
      Verify the actual bill total, choose the debit wallet and budget, and atomically record price history + debit wallet + create <strong>one</strong> linked Finance expense via <code>Idempotency-Key</code>.
    </td>
  </tr>
</table>

---

### 5. Timezone-Locked Routines, Prioritized Tasks, Reminders & Notifications

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/11-routines.png" alt="NYXIE Daily Routines and Ordered Step Checklists" width="100%" />
      <br />
      <strong>Daily & Recurring Routines (<code>/routines</code>)</strong><br />
      Create RFC 5545 recurring blocks anchored to local wall-clock time (e.g., <code>06:30 Asia/Kolkata</code>), check off ordered steps with minute durations, reorder routines, or pause/resume schedules cleanly.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/12-tasks.png" alt="NYXIE Task Manager with Priority and Color Tags" width="100%" />
      <br />
      <strong>Task Manager (<code>/tasks</code>)</strong><br />
      Track deadlines, 6 pastel color tags, priority tiers (<code>urgent</code>, <code>high</code>, <code>medium</code>, <code>low</code>), optional recurrence, and checklists across <code>Upcoming</code>, <code>Overdue</code>, and <code>Completed</code> tabs with one-click <code>Snooze +1h</code>.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/13-reminders.png" alt="NYXIE Category Reminders" width="100%" />
      <br />
      <strong>Timezone-Aware Reminders (<code>/reminders</code>)</strong><br />
      Schedule one-time or recurring alerts across bills, budgets, water, routines, groceries, habits, and goals with <code>Snooze 30m</code> or <code>Dismiss</code> controls.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/14-notifications.png" alt="NYXIE Notification Center, Quiet Hours and Web Push" width="100%" />
      <br />
      <strong>Notification Inbox & Web Push (<code>/notifications</code>)</strong><br />
      Filter unread alerts, enforce overnight quiet hours, set a daily morning summary time, customize per-category delivery, and subscribe browsers via VAPID Web Push (with explicit Safari/iOS home-screen PWA guidance).
    </td>
  </tr>
</table>

---

### 6. Habits, Personal Goals & Optional Nutrition

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/15-habits.png" alt="NYXIE Habit Tracker with Streaks" width="100%" />
      <br />
      <strong>Habit Tracker (<code>/habits</code>)</strong><br />
      Track boolean (<code>Yes / No</code>), numeric (<code>litres</code>), and timed (<code>mins</code>) daily habits with automatic <strong>Current</strong>, <strong>Best</strong>, and <strong>Total</strong> streak calculations.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/16-goals.png" alt="NYXIE Personal Goals and Milestones" width="100%" />
      <br />
      <strong>Personal Goals & Milestones (<code>/goals</code>)</strong><br />
      Monitor long-term financial, fitness, learning, or personal milestones with live visual progress bars, target deadlines, and incremental progress updates.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/17-nutrition.png" alt="NYXIE Food and Nutrition Targets Dashboard" width="100%" />
      <br />
      <strong>Food & Nutrition Log (<code>/nutrition</code>)</strong><br />
      Optional module with configurable daily calorie, protein, carb, and fat targets, meal-slot logging, and explicit informational estimate disclosures.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/18-nutrition-planner.png" alt="NYXIE Meal Planner to Shopping List Bridge" width="100%" />
      <br />
      <strong>Meal Planner → Ration Bridge (<code>/nutrition/planner</code>)</strong><br />
      Plan meals with structured ingredients (<code>Name:Qty:Unit</code>) and push missing ingredients straight into any Ration shopping list in one click.
    </td>
  </tr>
</table>

---

### 7. Built-In Paragraph Schedule Builder & Optional BYOK AI Vault (`/assistant`, `/settings/ai`)

- **Paragraph Schedule Builder (`/assistant`):** Type or paste a plain-English paragraph describing wake/sleep times, routines, meals, groceries, budgets, and habits, and let the **built-in zero-cost Local Parser** auto-populate every relevant module at once—with auto-module activation (e.g., auto-enabling Nutrition), **Auto-Apply (with Undo)** vs. **Preview First**, per-item **Undo**, and **Undo All**.

<p align="center">
  <img src="docs/images/19-assistant.png" alt="NYXIE Paragraph Schedule Builder Applying 6 Undoable Actions Across Modules" width="960" />
</p>

- **Optional BYOK AI Key Vault (`/settings/ai`):** Unlock full conversational tool calling anytime using your own **Google Gemini**, **OpenAI**, or **Anthropic** key encrypted server-side with **AES-256-GCM**, complete with live model discovery/testing, Dashboard Insight toggle, and full AI tool invocation audit logs.

<p align="center">
  <img src="docs/images/20-ai-vault.png" alt="NYXIE AES-256-GCM Encrypted BYOK AI Provider Vault" width="960" />
</p>

---

### 8. Multi-Theme Engine, 434+ IANA Timezones, Privacy & Export (`/settings`, `/profile`)

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/21-settings-dark.png" alt="NYXIE Settings in Neo-Brutalist Dark Mode with 434+ IANA Timezones" width="100%" />
      <br />
      <strong>Neo-Brutalist Dark & 434+ IANA Timezones (<code>/settings</code>)</strong><br />
      Switch effortlessly across <strong>Neo-Brutalist Cream</strong>, <strong>Neo-Brutalist Dark</strong>, and <strong>High Contrast</strong>, search all 434+ IANA timezones (or auto-detect), toggle compact density, and enable/disable modules cleanly.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/22-dashboard-high-contrast.png" alt="NYXIE Dashboard in High Contrast Accessibility Mode" width="100%" />
      <br />
      <strong>High Contrast Accessibility Mode (<code>/dashboard</code>)</strong><br />
      Designed for maximum legibility with stark contrast borders, pure surfaces, and preserved semantic color tags across every timeline card, countdown badge, and panel.
    </td>
  </tr>
</table>

- **Profile, JSON Backup & Security Audit Trail (`/profile`):** Export your entire workspace as portable JSON (`GET /api/export`, encrypted AI keys redacted), clear all saved data while staying signed in (`CLEAR`), permanently cascade-delete your account (`DELETE`), and inspect timestamped **Recent Security Audit Events**.

<p align="center">
  <img src="docs/images/23-profile-export.png" alt="NYXIE Profile, JSON Export, Data Reset and Audit Trail" width="960" />
</p>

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
- **Nutrition → Ration:** Add ingredients from planned meals in `src/app/(dashboard)/nutrition/planner/MealPlannerClient.tsx` straight into your shopping list without touching your budget.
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
| **Backend, Auth & DB** | `firebase` (`13.5.1`), `firebase-admin` (`13.10.0`) | Firebase Auth (Email/Password + Google OAuth), HTTP-only session cookies, Cloud Firestore, optional Storage, plus local JSON dev harness |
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
