# Security & Privacy Architecture — Personal Life OS

## 1. Authentication & Session Model

- **Provider:** Firebase Authentication (email/password sign-up & sign-in, password reset emails, email verification links via Identity Toolkit REST + Firebase Client SDK).
- **HTTP-Only Session Cookies:** On login/sign-up, short-lived Firebase ID tokens are exchanged server-side via `adminAuth.createSessionCookie(idToken, ...)` into an `HttpOnly`, `SameSite=Lax` cookie (`FIREBASE_SESSION_COOKIE = "__session"`).
- **Server Verification:** Every Server Component, Server Action, and `/api/*` Route Handler resolves the authenticated identity via `getAuthenticatedUser()` (`src/services/auth/session.ts`), which calls `adminAuth.verifySessionCookie(sessionCookie, true)` (enforcing revocation checks).
- **Zero Client Secret Leakage:** `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `ENCRYPTION_KEY`, `VAPID_PRIVATE_KEY`, and `CRON_SECRET` reside strictly in server-only modules (`src/lib/env.ts` `getServerEnv()`) and are never imported into `'use client'` files or `src/proxy.ts`.

---

## 2. Cloud Firestore & Storage Security Rules

- `firestore.rules` enforces tenant isolation across `/users/{userId}/{document=**}` (`request.auth != null && request.auth.uid == userId`), append-only semantics on `/users/{userId}/audit_logs/{logId}` (`allow update, delete: if false;`), owner-checked reads/writes on `/notification_jobs/{jobId}`, and a catch-all `allow read, write: if false;` default deny.
- `storage.rules` restricts `/receipts/{userId}/{allPaths=**}` to `request.auth != null && request.auth.uid == userId`, enforcing a `5 MB` maximum object size and `image/jpeg`, `image/png`, `image/webp`, or `application/pdf` content types (with a server-side check + local fallback when `FIREBASE_STORAGE_BUCKET` is unset on Spark).

---

## 3. BYOK AI Key Vault (`AES-256-GCM`)

User-supplied API keys (OpenAI, Google Gemini, Anthropic) are protected using Node.js `crypto`:
- **Algorithm:** `aes-256-gcm` with a 32-byte server-only `ENCRYPTION_KEY`.
- **Per-Record Random IV:** A fresh 12-byte `crypto.randomBytes(12)` IV is generated on every insert or rotation.
- **Persistence:** `/users/{uid}/ai_connections/{connId}` stores `encrypted_key` (ciphertext), `key_iv`, `key_auth_tag`, and `key_last4` only.
- **Runtime Decryption:** Keys are decrypted only in server memory for the duration of an authenticated AI request and never returned to the browser, stored in `localStorage`/IndexedDB, or written to logs.

---

## 4. AI Safety & Tool Execution Guardrails

1. **No Arbitrary Queries:** The AI assistant never constructs raw database queries or reads collections directly from model text.
2. **Server-Bound Identity:** Every tool handler receives `userId` strictly from the verified server session (`getAuthenticatedUser()`)—never from model arguments.
3. **Strict Zod Argument Validation:** All 13 AI tools validate inputs against strict Zod schemas before execution.
4. **Confirmation Gate for Mutations:** Read-only tools (`get_budget_summary`, `get_recent_transactions`, `get_shopping_list`, `get_tasks`, `get_habit_summary`, `get_goal_progress`, and pure `suggest_*` helpers) run directly. Mutating tools (`create_transaction`, `create_shopping_list`, `create_task`, `create_reminder`, or budget/schedule changes) persist a server-side `pending_confirmation` payload in `/users/{uid}/ai_messages/{msgId}` and return a preview card. Execution occurs **only** after explicit user confirmation via `POST /api/ai/confirm-action`.
5. **Auditability:** All AI invocations and confirmed mutations log to `ai_usage_logs` and `audit_logs`.

---

## 5. HTTP, CSP, CSRF, Rate Limiting & Error Handling

- **Security Headers (`next.config.ts`):**
  - `Content-Security-Policy` allowing Firebase Auth/Firestore origins (`identitytoolkit.googleapis.com`, `securetoken.googleapis.com`, `*.googleapis.com`, `*.firebaseio.com`, `firebasestorage.googleapis.com`) and Vercel Live/Toolbar origins (`vercel.live`, `vercel.com`, `assets.vercel.com`, `*.pusher.com`) while blocking `frame-ancestors 'none'`.
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- **CSRF Protection:** State-changing `/api/*` requests verify `Origin` / `Referer` against the configured app origin in `src/lib/security/csrf.ts` alongside `SameSite=Lax` HTTP-only session cookies.
- **Cron Protection:** `/api/cron/notifications` requires header `x-cron-secret` matching server `CRON_SECRET`.
- **Rate Limiting:** Sliding-window per-IP/per-user rate limiter on `/api/ai/*`, `/api/finance/receipts`, and auth mutation flows.
- **Safe Error Handling:** Server errors return sanitized messages + correlation IDs; internal database errors or private credentials are never serialized to clients.

---

## 6. Data Portability, Account Deletion & PWA Notification Caveats

- **Data Export (`GET /api/export`):** Exports the authenticated user's structured JSON snapshot across all user subcollections and metadata docs while explicitly redacting encrypted BYOK ciphertext/IV/tag fields.
- **Account Deletion:** Deletes `/users/{uid}` recursively via `db.recursiveDelete`, removes matching `/notification_jobs` documents, cleans optional Storage receipts, and calls `adminAuth.deleteUser(uid)`.
- **PWA Push & iOS/iPadOS Disclosure:** On iOS/iPadOS, Web Push requires iOS 16.4+ and installing the PWA to the Home Screen via Safari Share -> "Add to Home Screen". Notification Center explicitly discloses that PWA Web Push depends on OS background/network policies and is not a guaranteed native alarm clock.
