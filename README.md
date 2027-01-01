<p align="center">
  <img src="docs/images/nyxie-mascot.png" alt="NYXIE Mascot waving from portal" width="230" />
</p>

<h1 align="center">NYXIE — Your Daily Life Stack</h1>

<p align="center">
  <strong>A manual-first, offline-ready Everyday Life & Household Operating System built as a hardened Neo-Brutalist PWA.</strong><br/>
  Personal Finance (ISO 4127 <code>*_minor</code> integer precision & atomic transfers) · Monthly Ration & Groceries · Timezone-Locked Routines & Tasks · Habits & Goals · Optional Nutrition · Built-In Paragraph Schedule Parser + Optional Preview-First BYOK AI
</p>

<p align="center">
  <a href="https://nyxie-rho.vercel.app"><strong>Live App</strong></a> ·
  <a href="#feature-by-feature-showcase">Feature Showcase</a> ·
  <a href="#security-privacy--hardening">Security</a> ·
  <a href="#how-nyxie-compares-to-other-apps">App Comparison</a> ·
  <a href="#how-nyxie-works">Architecture</a> ·
  <a href="#technology-stack">Tech Stack</a> ·
  <a href="#developer-setup--deployment">Developer Setup</a>
</p>

---

## Table of Contents

1. [Why NYXIE Exists](#why-nyxie-exists)
2. [Feature-by-Feature Showcase](#feature-by-feature-showcase)
3. [Security, Privacy & Hardening](#security-privacy--hardening)
4. [How NYXIE Compares to Other Apps](#how-nyxie-compares-to-other-apps)
5. [Why NYXIE Is Better](#why-nyxie-is-better)
6. [How NYXIE Works](#how-nyxie-works)
7. [Technology Stack](#technology-stack)
8. [How to Use NYXIE](#how-to-use-nyxie)
9. [Developer Setup & Deployment](#developer-setup--deployment)
10. [Free-Tier vs. Optional Cost Breakdown](#free-tier-vs-optional-cost-breakdown)
11. [Verification & Testing](#verification--testing)
12. [Further Documentation](#further-documentation)

---

## Why NYXIE Exists

Most people run their day across five disconnected tools: a banking or expense app for money, a notes app for groceries, a calendar/to-do app for deadlines, a habit app for streaks, and an AI chat window that forgets everything once the conversation scrolls away.

**NYXIE unifies everyday household and personal execution into one hardened system of record**:
- **Manual-first guarantee:** Every core feature works deterministically with **zero AI key required**.
- **Connected real-world guardrails:** Planned grocery lists and planned expenses never touch your actual bank balance until you explicitly confirm purchase.
- **Built for daily reliability:** Offline-capable via an owner-isolated IndexedDB queue + non-caching Service Worker, locked to your IANA timezone across Daylight Saving Time (DST) transitions, protected with distributed rate limiting and CSPRNG nonce-based CSP, and exportable as structured JSON anytime.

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
      Set your display name, default currency with ISO 4127 <code>0</code>-/<code>2</code>-/<code>3</code>-decimal support (<code>INR</code>, <code>USD</code>, <code>EUR</code>, <code>GBP</code>, <code>AED</code>, <code>SGD</code>, <code>JPY</code>, <code>KRW</code>, <code>VND</code>, <code>KWD</code>, <code>BHD</code>, <code>OMR</code>), searchable <strong>434+ IANA timezones</strong> (canonicalized, e.g., <code>Asia/Calcutta</code> → <code>Asia/Kolkata</code>, with one-click <strong>Detect</strong>), monthly budget target, wake/sleep schedule (<code>HH:mm</code> Zod-validated), and active modules.
    </td>
  </tr>
</table>

- **Interactive Mascot Walkthrough (`NyxeCoachMascot`):** Greets first-time users directly over the dashboard workspace and can be replayed anytime via the top-bar **Guide** button to tour enabled modules step by step.

<p align="center">
  <img src="docs/images/03-mascot-walkthrough.png" alt="Welcome to NYXIE Mascot Walkthrough Overlay" width="960" />
</p>

---

### 2. Daily Command Center (`/dashboard`) & Unified Calendar (`/calendar`)

- **Daily Command Center (`/dashboard`):** Combines a 7-day Week Strip calendar, a live **Hero Countdown Card** (`Days : Hours : Mins` ticking to your highest-priority obligation with inline completion note), Budget & Ration pulse metrics, honest zero-count empty states on fresh accounts, the **Urgent & Today** priority queue, a filterable **Unified Timeline** (`Card | Block | Table` views, `Simple` toggle, `ALL | TASKS | ROUTINES | BILLS | REMINDERS`, color tags, quick-add, export), and a bottom **Analytics Strip** (Task Statistics radial gauge, `NYXIE Mix` bubbles, and 4-week activity bars).

<p align="center">
  <img src="docs/images/04-dashboard-command-center.png" alt="NYXIE Daily Command Center Dashboard" width="960" />
</p>

- **Unified Calendar (`/calendar`):** Projects all tasks, RFC 5545 routines, bills, and reminders into your chosen IANA timezone across full month and day agendas, with refined responsive layout and `>=44×44px` mobile touch targets across day buttons and interactive controls.

<p align="center">
  <img src="docs/images/05-calendar.png" alt="NYXIE Monthly Calendar Grid" width="960" />
</p>

---

### 3. Personal Finance, Wallets, Transfers & Ledger (`/finance`)

- **Personal Finance Overview (`/finance`):** Tracks wallets (`Bank`, `UPI`, `Cash`, `Card`, `Savings`) with **full wallet edit, archive, and delete CRUD** (`PATCH`/`DELETE /api/finance/wallets/[id]` with transaction-reference safeguards), integer minor-unit totals (`*_minor` via ISO 4127 decimal precision), **Actual Spend** vs. **Actual Income** vs. **Planned & Reserved** separation, actual spending bar charts by category, and the full transaction ledger—including automatic `Ration:` entries from grocery checkouts.

<p align="center">
  <img src="docs/images/06-finance-overview.png" alt="NYXIE Personal Finance Overview" width="960" />
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/07-finance-budgets.png" alt="NYXIE Budgets Management" width="100%" />
      <br />
      <strong>Monthly & Custom Budgets (<code>/finance/budgets</code>)</strong><br />
      Set period limits, category allocations, and alert thresholds (<code>80%</code> default). Planned commitments stay tracked beside Actual Spend without causing false overspend alerts. Wallet and budget ownership are validated inside the write transaction.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/08-finance-new-tx.png" alt="NYXIE New Transaction Form with Receipt Attachment" width="100%" />
      <br />
      <strong>Transactions, Atomic Transfers & Receipts (<code>/finance/transactions/new</code>)</strong><br />
      Record income, expenses, or <strong>atomic wallet-to-wallet transfers</strong> (debit source, credit destination, reject same-wallet transfers) as <code>Actual</code>, <code>Planned</code>, or <code>Reserved</code>. Receipts (<code>JPEG/PNG/WEBP/PDF</code> up to <code>5 MB</code>) are validated server-side via magic bytes, assigned canonical extensions, and served exclusively to the owner via <code>GET /api/finance/receipts/[...path]</code>.
    </td>
  </tr>
</table>

---

### 4. Monthly Ration, Price History & Atomic Checkout (`/ration`)

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/09-ration-hub.png" alt="NYXIE Ration and Grocery Planner Overview" width="100%" />
      <br />
      <strong>Ration & Grocery Planner (<code>/ration</code>)</strong><br />
      Keep planned grocery estimates isolated from Finance budgets until checkout, manage monthly/weekly lists and reusable templates, and review confirmed ration spending formatted with the shared ISO 4127 currency helper.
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
      Quick-pick staples from the Catalogue or add custom items, edit quantities, delete items (<code>DELETE /api/ration/lists/[id]/items</code>), monitor live estimated totals, and check off items <code>in cart</code> while shopping offline or online. <strong>Purchased lists are locked</strong> against accidental edits or deletion while linked to Finance transactions.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/10-ration-checkout.png" alt="NYXIE Atomic Confirm Purchase Checkout" width="100%" />
      <br />
      <strong>Atomic Purchase Confirmation (<code>/ration/lists/[id]/confirm</code>)</strong><br />
      Reconcile per-item actual quantities and unit prices, verify the bill total, choose the debit wallet and budget (ownership-validated), and atomically record price history + debit wallet + create <strong>one</strong> linked Finance expense. Idempotency is checked before any mutation so retries never duplicate expenses or price history.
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
      Create and edit RFC 5545 recurring blocks anchored to local wall-clock time (e.g., <code>06:30 Asia/Kolkata</code>), check off ordered steps with minute durations, delete individual steps, reorder routines, or pause/resume schedules cleanly.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/12-tasks.png" alt="NYXIE Task Manager with Priority and Color Tags" width="100%" />
      <br />
      <strong>Task Manager (<code>/tasks</code>)</strong><br />
      Create and edit tasks and checklist items with deadlines, 6 pastel color tags, priority tiers (<code>urgent</code>, <code>high</code>, <code>medium</code>, <code>low</code>), optional recurrence, and tabs for <code>Upcoming</code>, <code>Overdue</code>, and <code>Completed</code> with one-click <code>Snooze +1h</code>.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/13-reminders.png" alt="NYXIE Category Reminders" width="100%" />
      <br />
      <strong>Timezone-Aware Reminders (<code>/reminders</code>)</strong><br />
      Schedule one-time or recurring alerts across bills, budgets, water, routines, groceries, habits, and goals with <code>Snooze 30m</code> or <code>Dismiss</code> controls and explicit API error feedback on failed mutations.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/14-notifications.png" alt="NYXIE Notification Center, Quiet Hours and Web Push" width="100%" />
      <br />
      <strong>Notification Inbox & SSRF-Hardened Web Push (<code>/notifications</code>)</strong><br />
      Filter unread alerts, enforce overnight quiet hours, set a daily morning summary time, customize per-category delivery, and subscribe browsers via VAPID Web Push with allowlisted push providers and connection-time SSRF protection (plus explicit Safari/iOS home-screen PWA guidance).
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
      Create and edit boolean (<code>Yes / No</code>), numeric (<code>litres</code>), and timed (<code>mins</code>) daily habits with automatic <strong>Current</strong>, <strong>Best</strong>, and <strong>Total</strong> streak calculations.
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/16-goals.png" alt="NYXIE Personal Goals and Milestones" width="100%" />
      <br />
      <strong>Personal Goals & Milestones (<code>/goals</code>)</strong><br />
      Create and edit long-term goals, add/toggle/delete milestones, and track live progress bars with automatic completion status recalculation if progress drops below target.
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
      Plan meals with structured ingredients (<code>Name:Qty:Unit</code>) and push missing ingredients straight into any active (unlocked) Ration shopping list in one click.
    </td>
  </tr>
</table>

---

### 7. Built-In Paragraph Schedule Builder & Optional Preview-First BYOK AI (`/assistant`, `/settings/ai`)

- **Paragraph Schedule Builder (`/assistant`):** Type or paste a plain-English paragraph describing wake/sleep times, routines, meals, groceries, budgets, and habits, and let the **built-in zero-cost Local Parser** populate every relevant module—with auto-module activation (e.g., auto-enabling Nutrition), **Preview First by default** (`auto_apply_mutations: false`), optional **Auto-Apply (with Undo)** for low-risk actions, per-item **Undo**, and **Undo All**.

<p align="center">
  <img src="docs/images/19-assistant.png" alt="NYXIE Paragraph Schedule Builder Applying Undoable Actions Across Modules" width="960" />
</p>

- **Optional BYOK AI Key Vault (`/settings/ai`):** Unlock conversational tool calling across **69 Zod-validated tool schemas** using your own **Google Gemini** (key sent via `x-goog-api-key` header, never URL query strings), **OpenAI**, or **Anthropic** key encrypted server-side with **AES-256-GCM**. **25 server-enforced `ALWAYS_CONFIRM_AI_TOOLS`** (all destructive, financial, purchase-confirmation, wallet/budget, and schedule/notification preference mutations) require explicit confirmation via `POST /api/ai/confirm-action` even when auto-apply is enabled.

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
      Switch effortlessly across <strong>Neo-Brutalist Cream</strong>, <strong>Neo-Brutalist Dark</strong>, and <strong>High Contrast</strong>, search all 434+ canonicalized IANA timezones (or auto-detect), toggle compact density, and enable/disable modules with shared Zod validation (<code>src/lib/validation/preferences.ts</code>).
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/22-dashboard-high-contrast.png" alt="NYXIE Dashboard in High Contrast Accessibility Mode" width="100%" />
      <br />
      <strong>High Contrast Accessibility Mode (<code>/dashboard</code>)</strong><br />
      Designed for maximum legibility with stark contrast borders, pure surfaces, and preserved semantic color tags across every timeline card, countdown badge, and panel.
    </td>
  </tr>
</table>

- **Profile, JSON Backup & Security Audit Trail (`/profile`):** Export your entire workspace as portable JSON (`GET /api/export` with `Cache-Control: private, no-store, max-age=0`, `Pragma: no-cache`, rate limiting, up to **5,000** audit log entries, and redacted BYOK ciphertext/IV/tag metadata), clear all saved data while staying signed in (`CLEAR`), permanently cascade-delete your account via server-confirmed **`DELETE /api/auth/account`** (browser storage scrubbed only after server confirmation), and inspect timestamped **Recent Security Audit Events**.

<p align="center">
  <img src="docs/images/23-profile-export.png" alt="NYXIE Profile, JSON Export, Data Reset and Audit Trail" width="960" />
</p>

---

## Security, Privacy & Hardening

Following a full OWASP end-to-end QA and security audit (remediating `FIX-001` through `FIX-034` plus production runtime hardening), NYXIE enforces defense-in-depth across every layer:

| Area | Controls Implemented |
| --- | --- |
| **HTTP Headers & Strict CSP** | Per-request CSPRNG **nonce-based `Content-Security-Policy`** (`src/proxy.ts` — zero `'unsafe-inline'` scripts; Vercel Toolbar/Live origins restricted to dev/preview only), Zod v4 `jitless: true` client config (zero `Function()` CSP violations in Firefox), runtime `Strict-Transport-Security` (`VERCEL_ENV === "production"` or `FORCE_HSTS=1`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`. |
| **Auth, Sessions & CSRF** | Firebase HTTP-only `SameSite=Lax` session cookies (`__session`) verified with revocation checks before redirecting (eliminating stale-cookie redirect loops), signup anti-enumeration, strict same-origin `Origin`/`Referer` CSRF verification (`src/lib/security/csrf.ts`), constant-time `CRON_SECRET` checks in every environment, and explicit production rejection of `E2E_LOCAL_HARNESS=1`. |
| **3-Tier Distributed Rate Limiting** | `src/lib/security/rate-limit.ts` uses (1) **Upstash Redis REST** atomic Lua script when configured, (2) **Firestore atomic transaction counters** (`_rate_limits/{sha256}` with `expiresAt` TTL field), or (3) bounded in-memory TTL store strictly in local harness / dev / Vitest. Production **fails closed with HTTP `503`** if no shared store is reachable. |
| **Firestore & Storage Rules** | Default-deny `firestore.rules` with zero overlapping recursive wildcards (OR-semantics safe) and all client writes blocked; server-only collections (`_idempotency`, `ai_connections`, `push_subscriptions`, `_rate_limits`) deny both client reads and writes; `audit_logs` is append-only (owner reads only). `storage.rules` denies direct client writes; receipts upload exclusively via `POST /api/finance/receipts` with magic-byte checks and owner-scoped `GET /api/finance/receipts/[...path]`. |
| **Web Push SSRF Protection** | `src/lib/security/push-url.ts` + `src/modules/notifications/push.ts` enforce an allowlist of known Web Push providers, block private/loopback/link-local/metadata IPv4 & IPv6 ranges (including IPv4-mapped `::ffff:`), verify destinations at **connection time** via custom `https.Agent` DNS lookup callback (preventing DNS rebinding), disable redirects, avoid proxy bypass, and cap response bodies at `64 KiB`. |
| **Offline Queue & SW Privacy** | `public/sw.js` **never caches authenticated HTML**—only allowlisted public static assets, icons, manifest, and `/offline` fallback (with clean offline rejection handling). Dexie `syncQueue` binds every queued mutation to `ownerUserId`, quarantines legacy ownerless v1 records, pauses replay on `401`/`403`, and scrubs IndexedDB, non-shell Cache Storage, and user `sessionStorage` markers on logout (even offline) and after server-confirmed account deletion. |
| **AI Vault & Tool Safety** | AES-256-GCM encryption (`ENCRYPTION_KEY`, fresh 12-byte IV per record), Gemini API key passed via `x-goog-api-key` header, browser-safe `src/modules/ai/catalog.ts` split (keeps `node:crypto` polyfills out of client bundles), `Preview First` default, and `25` server-enforced `ALWAYS_CONFIRM_AI_TOOLS`. |
| **Privacy-Safe Logging & Errors** | Shared typed client mutation helper (`src/lib/client/api.ts`) surfaces explicit errors without false success states. Server logs (`src/lib/security/audit.ts`) and Cloudflare Cron Worker (`workers/nyxie-cron/worker.js`) emit SHA-256 truncated identifier hashes, status codes, and numeric counters only—never passwords, tokens, API keys, push endpoints, or response bodies. |

---

## How NYXIE Compares to Other Apps

| Capability | **NYXIE** | **Gemini / ChatGPT / Claude** | **Notion** | **Todoist / TickTick** | **YNAB / Expense Trackers** | **Google Keep / Apple Notes** |
| --- | --- | --- | --- | --- | --- | --- |
| **Unified Money + Groceries + Schedule + Habits** | Built-in & natively connected | Chat text only; forgets across threads | Requires building & maintaining complex templates | Tasks/habits only; no finance or ration ledger | Finance only; no routines, rations, or habits | Unstructured checklists & notes |
| **Connected Meal → Ration → Finance Flow** | One-click meal ingredients → active shopping list → atomic checkout expense | Text suggestions only | Manual database formulas | Not supported | Not supported | Not supported |
| **Exact ISO 4127 Minor-Unit Math** | Integer `*_minor` storage (`0`/`2`/`3` decimals) — zero float or 10×/100× drift | Prone to LLM arithmetic/rounding drift | Floating-point table formulas | Not supported | Yes (finance-only) | Not supported |
| **Planned vs. Actual Budget Guard** | Planned & reserved items excluded from actual spend until confirmed | No stateful enforcement | Manual status filters | Not supported | Varies by app | Not supported |
| **Timezone-Locked RFC 5545 Routines** | 434+ canonical IANA zones, DST-safe wall-clock projection | Can trigger separate OS alarms, no multi-step tracking | Basic reminders | Recurring tasks | Bill reminders only | Basic time reminders |
| **Offline Writes & Identity Isolation** | `ownerUserId`-bound Dexie `syncQueue` + `Idempotency-Key` replay; zero auth HTML cached | Requires internet & cloud API | Limited offline caching | Good offline tasks | Usually online-first | Good offline notes |
| **AI Privacy, Cost & Control** | Free built-in local parser + optional BYOK (`AES-256-GCM`) with Preview First, 25 forced-confirm tools & `Undo All` | Vendor cloud lock-in; subscription or per-prompt limits | Paid AI add-on | Paid tiers for AI | No AI schedule builder | No workflow execution |
| **Data Portability & Wipe** | `no-store` JSON export (up to 5,000 audit logs, secrets redacted) + full cascade delete | Platform export only | Markdown/CSV export | CSV export | CSV export | Takeout export |

---

## Why NYXIE Is Better

### 1. Connected App-to-App Workflows (Not Dead Silos)
- **Nutrition → Ration:** Add ingredients from planned meals in `src/app/(dashboard)/nutrition/planner/MealPlannerClient.tsx` straight into any unlocked shopping list without touching your budget.
- **Ration → Finance:** Track staple unit prices across stores, check off items in the aisle, and tap **Confirm Purchase** to reconcile per-item actuals, atomically lock the list, record price history, debit your chosen wallet, and log **one** actual Finance transaction.
- **Tasks + Routines + Bills + Reminders → Unified Timeline:** Everything converges into one `Card | Block | Table` schedule view with a live `Days : Hours : Mins` Hero Countdown for your highest-priority item.

### 2. Why Not Just Use Gemini or Any LLM?
Even when phone assistants can trigger your Clock app to set an alarm or drop text into Notes, they connect **Voice → Separate Apps**—they do **not** connect **App → App**:
- An OS alarm wakes you up, then stops; it doesn't track ordered morning routine checklists, habit streaks, or milestone progress bars.
- Dropping *"Buy 5 kg rice"* into a notes app doesn't look up historical prices, lock your purchased receipt against accidental edits, protect your monthly budget until checkout, or update your wallet balance when you pay.
- **NYXIE** gives you a persistent, relational workspace **and** includes a zero-cost deterministic **Local Paragraph Parser** (`src/modules/ai/local-parser.ts`) that turns a plain paragraph about your day into structured routines, tasks, reminders, habits, goals, meals, groceries, and expenses—plus optional **BYOK AI** (Google Gemini, OpenAI, or Anthropic) defaulting to **Preview First** with **Undo All**.

### 3. Integer-Exact ISO 4127 Monetary Precision
All monetary values are stored and summed as integers in minor units (`*_minor`), respecting **0-decimal** (`JPY`, `KRW`, `VND`), **2-decimal** (`INR`, `USD`, `EUR`, `GBP`, `AED`, `SGD`), and **3-decimal** (`KWD`, `BHD`, `OMR`) ISO 4127 currencies—eliminating floating-point rounding bugs (`0.1 + 0.2 !== 0.3`) and 10×/100× conversion errors.

### 4. Global Timezone, Theme & Accessibility Completeness
- **434+ Canonical IANA Timezones:** Search by city, region, alias (`IST`, `India`, `EST`), or UTC offset (`UTC+05:30`, `UTC+05:45`), or click **Detect** across Settings, Onboarding, and Notification Preferences.
- **3 Working Neo-Brutalist Themes:** Instant switching and persistent styling across **Neo-Brutalist Cream (`light`)**, **Neo-Brutalist Dark (`dark`)**, and **High Contrast (`high_contrast`)** with proper `color-scheme` support and `>=44×44px` mobile touch targets.

---

## How NYXIE Works

### System Architecture

```mermaid
flowchart TB
  UI["Next.js 16 App Router UI + PWA<br/>(Light / Dark / High-Contrast · 434+ IANA Timezones · >=44px Touch Targets)"]
  IDB["Owner-Bound IndexedDB Queue (Dexie)<br/>ownerUserId + Idempotency-Key · Legacy v1 Quarantine"]
  SW["First-Party Service Worker (public/sw.js)<br/>Public static assets + /offline only (no auth HTML)"]
  PROXY["Edge/Middleware Proxy (src/proxy.ts)<br/>CSPRNG Nonce CSP · HSTS · Session Verify"]

  UI --> PROXY
  PROXY --> API["48 Dynamic Route Handlers (/api/*)<br/>CSRF · Rate Limit · Zod · Idempotency"]
  PROXY --> SA["Server Actions<br/>Online-only · HTTP-only Session Cookies"]
  UI -->|When offline| IDB
  IDB -->|Auto-replay on reconnect / pause on 401/403| API
  SW -.-> UI

  API --> AUTH["Session Guard (getAuthenticatedUser)"]
  SA --> AUTH
  API --> RL["3-Tier Distributed Rate Limiter<br/>Upstash Redis REST Lua → Firestore _rate_limits → Dev/Test"]

  AUTH --> DB["Cloud Firestore (/users/{uid}/...) + storage.rules<br/>or Local Dev Harness (.tmp/lifeos-harness.json)"]
  AUTH --> VAULT["AES-256-GCM Key Vault<br/>Server-side decryption only"]
  API --> PARSER["Built-In Local Schedule Parser<br/>Zero API cost"]
  VAULT --> LLM["Optional BYOK AI Providers (69 Tool Schemas)<br/>25 Always-Confirm Tools · Gemini / OpenAI / Anthropic"]
  DB --> CRON["Cloudflare Cron Worker (workers/nyxie-cron)<br/>→ POST /api/cron/notifications (Quiet Hours + SSRF-Safe Push)"]
```

### Core Data & Execution Mechanics
1. **Strict Mutation Boundary:**
   - **48 Dynamic Route Handlers (`/api/*`)** handle all offline-syncable and duplicate-sensitive mutations (`transactions`, `wallets`, `budgets`, `receipts`, `ration`, `tasks`, `routines`, `reminders`, `habits`, `goals`, `nutrition`, `ai/chat`, `confirm-action`, `undo-action`, `auth/account`, `export`). Creates execute inside transactions checking `_idempotency/{keyHash}` so retries or offline sync replays never duplicate records.
   - **Server Actions** handle strictly online-only security & preference mutations (`signUpAction`, `signInAction`, `saveOnboardingAction`, `updateSettingsAction`, `saveNotificationPreferencesAction`, `saveAiConnectionAction`, `clearAllUserDataAction`, `deleteAccountAction`).
2. **UTC Storage, Local Wall-Clock Projection:**
   - Timestamps are persisted as UTC ISO-8601 strings and projected into your canonical IANA timezone via `date-fns-tz`.
   - Recurring routines anchor to local wall-clock time using `rrule` (`toFloatingWallClockDate`), preventing 1-hour shifts across Daylight Saving Time transitions.
3. **Notification Scheduler, Quiet Hours & SSRF-Safe Web Push:**
   - Scheduled alerts enqueue into `/notification_jobs`. A minute-level Cloudflare Workers Cron trigger (`workers/nyxie-cron/worker.js`) calls `POST /api/cron/notifications` with `x-cron-secret`, checks quiet hours (`quiet_start_local` – `quiet_end_local`), defers overnight pings until quiet exit UTC, deduplicates history entries by deterministic SHA-256 IDs, and dispatches VAPID Web Push through a connection-time SSRF-hardened HTTPS transport.

---

## Technology Stack

Every dependency below reflects the exact pinned versions in [`package.json`](package.json) and [`.nvmrc`](.nvmrc):

| Layer | Technologies & Packages | Purpose |
| --- | --- | --- |
| **Runtime** | `Node.js >= 24.12.0` (`.nvmrc` pinned to `24.12.0`; compatible with Vercel `24.x` / `26.x`) | Required by `@firebase/*` and `@firebase/rules-unit-testing` engines |
| **Framework & Language** | `next` (`16.5.3` Turbopack), `react` (`19.3.1`), `react-dom` (`19.3.1`), `typescript` (`6.0.3`) | App Router RSC/SSR, Server Actions, 48 dynamic Route Handlers, `src/proxy.ts` nonce CSP |
| **UI, Styling & Motion** | `tailwindcss` (`4.3.5`), `@tailwindcss/postcss` (`4.3.5`), `@fontsource-variable/inter` (`^6.0.0`), `lucide-react` (`1.96.0`), `motion` (`15.0.3`), `recharts` (`3.11.3`), `clsx` (`2.1.1`), `tailwind-merge` (`3.7.3`) | Neo-Brutalist theme token system (`light` / `dark` / `high_contrast`), animations, spending charts |
| **Forms & Validation** | `react-hook-form` (`7.94.0`), `@hookform/resolvers` (`7.0.29`), `zod` (`4.6.7`, client `jitless: true`) | Shared client + server schema validation across APIs, forms, and preferences |
| **Dates & Recurrence** | `date-fns` (`4.4.0`), `date-fns-tz` (`3.2.0`), `rrule` (`2.8.1`) | UTC ↔ canonical IANA timezone math (434+ zones) & RFC 5545 recurrence |
| **Backend, Auth & DB** | `firebase` (`13.5.1`), `firebase-admin` (`14.7.0` with scoped npm override `"jwks-rsa": { "jose": "5.10.0" }`) | Firebase Auth (Email/Password + Google OAuth), HTTP-only session cookies, Cloud Firestore, Storage, CJS-safe serverless loading on Vercel (`ERR_REQUIRE_ESM` fix) |
| **Rate Limiting & Cron** | Upstash Redis REST (optional) / Firestore `_rate_limits` atomic counters, Cloudflare Workers Cron (`workers/nyxie-cron/`) | 3-tier distributed rate limiting (fail-closed `503` in prod) + privacy-safe minute-level notification dispatch |
| **Offline & Notifications** | `dexie` (`4.4.7`), `web-push` (`4.0.0`), first-party `public/sw.js` | `ownerUserId`-bound IndexedDB queue, non-caching SW shell, connection-time SSRF-safe VAPID Web Push |
| **Optional BYOK AI** | `ai` (`7.1.20`), `@ai-sdk/react` (`4.0.216`), `@ai-sdk/google` (`4.0.149`), `@ai-sdk/openai` (`4.0.144`), `@ai-sdk/anthropic` (`4.0.128`) | 69 Zod-validated tools, browser-safe `catalog.ts` split, streaming, `x-goog-api-key` header |
| **Testing & Quality** | `vitest` (`5.1.2`), `@firebase/rules-unit-testing` (`6.0.0`), `@testing-library/react` (`16.3.3`), `@testing-library/jest-dom` (`8.0.0`), `jsdom` (`^26.1.0`), `@playwright/test` (`1.66.1`), `eslint` (`9.39.5`), `eslint-config-next` (`16.5.3`) | Unit, API integration, Firestore Emulator rules & rate-limit tests, and cross-browser Chromium/Firefox/WebKit E2E |

---

## How to Use NYXIE

### 1. Try Immediately Without Signing Up (`/demo`)
Open **`/demo`** to step through the **10-feature Interactive Zoom Walkthrough**. You can log sample expenses, confirm a monthly ration checkout into Finance, toggle routine steps, simulate going offline and syncing back online, and test the AI confirmation gate—all in a resettable sandbox.

### 2. Sign Up & Onboard (`/signup`, `/onboarding`)
- Create an account with **Email & Password** or **Continue with Google**.
- Set your display name, default ISO 4127 currency, searchable **IANA Timezone** (with one-click **Detect**), optional monthly budget target, wake/sleep schedule, and active modules (or skip onboarding and configure later).
- On first login, the non-blocking **NYXIE Mascot Walkthrough** guides you across each enabled module (replayable anytime via **Guide** / **Interactive Guide**).

### 3. Daily Command Center (`/dashboard` & `/calendar`)
- **7-Day Week Strip:** Jump across days to inspect dot-marked schedules.
- **Hero Countdown Card:** Automatically highlights your top priority task, reminder, routine, or goal with a live `Days : Hours : Mins` timer and direct completion button.
- **Unified Timeline:** Switch between **Card**, **Block**, and **Table** layouts, filter by `ALL | TASKS | ROUTINES | BILLS | REMINDERS` or color tag, and quick-add tasks inline.

### 4. Personal Finance & Monthly Ration (`/finance` & `/ration`)
1. Add, edit, or archive/delete wallets (`Bank`, `UPI`, `Cash`, `Card`, `Savings`) and monthly/custom budgets under **`/finance`** and **`/finance/budgets`**.
2. Log income, expenses, or atomic wallet-to-wallet transfers as **Actual**, **Planned**, or **Reserved** under **`/finance/transactions/new`** (with optional magic-byte-verified receipt upload). Only **Actual** transactions affect wallet balances and budget limits.
3. Build staple items and historical prices in **`/ration/products`**, create monthly or reusable template lists in **`/ration/lists`**, edit quantities or delete items while active, check items into your cart while shopping, and tap **Confirm Purchase** (`/ration/lists/[id]/confirm`) to reconcile actual per-item prices into one Finance expense and lock the purchased list.

### 5. Routines, Tasks, Habits, Goals & Nutrition
- **`/routines`:** Create and edit timezone-locked daily/weekly routines, ordered timed steps, and deletions.
- **`/tasks` & `/reminders`:** Create and edit prioritized deadlines, checklists, snoozes, and recurring reminders.
- **`/habits` & `/goals`:** Edit habits and goals, track streaks, delete milestones, and automatically recalculate goal completion status when progress changes.
- **`/nutrition`:** Optional calorie/macro targets, food log, and weekly **Meal Planner** that exports missing ingredients straight to any active shopping list.

### 6. Paragraph Schedule Builder & Optional AI (`/assistant` & `/settings/ai`)
- Paste a natural-language paragraph (e.g., wake/sleep times, routines, tasks, meals, groceries, budgets, expenses) into **`/assistant`**.
- Works **100% free in Manual Mode** via the built-in local parser, or connect your own **Google Gemini / OpenAI / Anthropic** key in **`/settings/ai`**. **Preview First** is enabled by default for safety; destructive, financial, and high-impact mutations always require explicit confirmation even if auto-apply is enabled for low-risk actions.

### 7. Themes, Timezones, Notifications & Data Control
- **`/settings`:** Switch between **Neo-Brutalist Cream (`light`)**, **Neo-Brutalist Dark (`dark`)**, and **High Contrast (`high_contrast`)** with live preview, select any of **434+ canonical IANA timezones**, and toggle modules.
- **`/notifications`:** Manage in-app inbox alerts, quiet hours, daily morning summary time, category toggles, and browser Web Push.
  - *iOS / iPadOS note:* Requires iOS 16.4+ and installing NYXIE via Safari **Share → Add to Home Screen** before enabling Web Push. Browser PWAs cannot guarantee native OS alarm-clock wakeups under aggressive battery-saver policies.
- **`/profile`:** Download a full `no-store` JSON backup (`/api/export`, up to 5,000 audit entries, secrets redacted), clear all saved workspace data while staying signed in (confirm with `CLEAR`), or permanently delete your account (confirm with `DELETE`).

---

## Developer Setup & Deployment

**Prerequisite:** `Node.js >= 24.12.0` (matches [`.nvmrc`](.nvmrc) and `package.json` `engines.node`).

### Option A: Zero-Config Local Development (No Firebase Required)
When Firebase credentials are omitted in development, NYXIE uses its isolated local JSON persistence harness (`.tmp/lifeos-harness.json`). `E2E_LOCAL_HARNESS=1` is strictly rejected in production.

```bash
git clone https://github.com/Aniket-ai-dev/NYXIE.git
cd NYXIE
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Option B: Production Setup (Firebase Spark + Vercel + Cloudflare Cron)

1. **Configure `.env.local` from [`.env.example`](.env.example):**
   - Set `NEXT_PUBLIC_APP_NAME="NYXIE"`, `NEXT_PUBLIC_APP_SHORT_NAME="NYXIE"`, and `NEXT_PUBLIC_APP_URL` (matching your production origin, e.g., `https://nyxie-rho.vercel.app`; redeploy after changing `NEXT_PUBLIC_*` values so build-time inlined email action links update). Add any secondary custom domains comma-separated in `ALLOWED_ORIGINS`.
   - Generate a 32-byte hex `ENCRYPTION_KEY` and `CRON_SECRET`:
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - Optional Web Push VAPID keys:
     ```bash
     npx web-push generate-vapid-keys
     ```
   - **Distributed Rate Limiting (required in production):** Either configure **Upstash Redis** (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`), **or** rely on the Firestore fallback by enabling a **GCP Console Firestore TTL policy** on collection group `_rate_limits`, field `expiresAt`. Without either shared store reachable, production fails closed with HTTP `503`.
   - Confirm **`E2E_LOCAL_HARNESS` is NOT set** in Vercel or any production environment.
2. **Create a Firebase Project (Spark Free Tier):**
   - Enable **Authentication → Email/Password** (and **Google** if desired), and add your production domain to **Authorized domains**.
   - Create a **Cloud Firestore** database in production mode and deploy rules & indexes:
     ```bash
     npx firebase-tools login
     npx firebase-tools use <YOUR_FIREBASE_PROJECT_ID>
     npx firebase-tools deploy --only firestore:rules,storage:rules,firestore:indexes
     ```
     *(If Firebase Storage is enabled for receipt uploads on Blaze, `storage.rules` denies direct client writes while server routes handle validated uploads/downloads.)*
   - Add `NEXT_PUBLIC_FIREBASE_*` and Service Account (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`) credentials to `.env.local` and Vercel Project Settings (Node.js Version `24.x` or `26.x`).
   - *ISP DNS tip:* Some regional ISPs occasionally return `NXDOMAIN` for `*.vercel.app`; attaching a custom domain in Vercel ensures uninterrupted access.
3. **Deploy Cloudflare Cron Worker (`workers/nyxie-cron/`):**
   - Confirm `NYXIE_APP_URL` in [`workers/nyxie-cron/wrangler.toml`](workers/nyxie-cron/wrangler.toml), store the shared secret, and deploy:
     ```bash
     npx wrangler secret put CRON_SECRET --config workers/nyxie-cron/wrangler.toml
     npx wrangler deploy --config workers/nyxie-cron/wrangler.toml
     ```

---

## Free-Tier vs. Optional Cost Breakdown

| Category | Components | Cost Notes |
| --- | --- | --- |
| **Open-Source Stack** | Next.js, React, Tailwind CSS, Lucide, Motion, RHF, Zod, Recharts, `date-fns`, `rrule`, Dexie, `web-push`, Firebase SDKs, Vercel AI SDK, Vitest, Playwright | **$0** |
| **Free Hosting, Rate Limiting & DB** | Vercel Hobby + Firebase Spark (Auth 50k MAU; Firestore 1 GiB storage, 50k reads / 20k writes daily; never auto-pauses) + optional Upstash Redis Free Tier + Cloudflare Workers Cron | **$0/mo** within free quotas |
| **Optional User-Paid Costs** | Personal OpenAI / Google Gemini / Anthropic BYOK API usage (only if AI is enabled with your key), custom domain, or Firebase Blaze / Vercel Pro if scaling beyond free quotas | **$0** by default |

---

## Verification & Testing

Run the full validation suite locally under `Node.js >= 24.12.0`:

```bash
npm run typecheck                                   # Strict TypeScript compilation (tsc --noEmit)
npm run lint                                        # ESLint + Next.js + React purity & accessibility checks
npm run test:unit                                   # Vitest unit & integration tests (31 files, 119 tests)
npm run build                                       # Production Next.js Turbopack build (48 dynamic API routes)
npm audit --omit=dev                                # Production dependency audit (0 vulnerabilities)
npx vitest run --config vitest.rules.config.mts     # Firestore Emulator rules & distributed rate-limit tests (2 files, 4 tests; requires Emulator)
npm run test:e2e                                    # Playwright E2E (app.spec.ts across 5 desktop/mobile Chromium/Firefox/WebKit projects + remediation-verify.spec.ts)
```

---

## Further Documentation

- [Architecture Specification](docs/ARCHITECTURE.md)
- [Database & Firestore Schema](docs/DATABASE.md)
- [Security & Privacy Model](docs/SECURITY.md)
- [Development Progress](docs/DEVELOPMENT_PROGRESS.md)
