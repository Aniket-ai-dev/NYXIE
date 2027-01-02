# Security & Privacy Architecture — Personal Life OS

## 1. Authentication & Session Model

- **Provider:** Firebase Authentication (email/password sign-up & sign-in, password reset emails, email verification links via Identity Toolkit REST + Firebase Client SDK).
- **HTTP-Only Session Cookies:** On login/sign-up, short-lived Firebase ID tokens are exchanged server-side via `adminAuth.createSessionCookie(idToken, ...)` into an `HttpOnly`, `SameSite=Lax` cookie (`FIREBASE_SESSION_COOKIE = "__session"`).
- **Server Verification:** Every Server Component, Server Action, and `/api/*` Route Handler resolves the authenticated identity via `getAuthenticatedUser()` (`src/services/auth/session.ts`), which calls `adminAuth.verifySessionCookie(sessionCookie, true)` (enforcing revocation checks).
- **Zero Client Secret Leakage:** `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `ENCRYPTION_KEY`, `VAPID_PRIVATE_KEY`, and `CRON_SECRET` reside strictly in server-only modules (`src/lib/env.ts` `getServerEnv()`) and are never imported into `'use client'` files or `src/proxy.ts`.

---

## 2. Cloud Firestore & Storage Security Rules

- `firestore.rules` enforces strict default-deny semantics with **no overlapping wildcard write rules** (OR semantics). Only explicitly allowlisted owner-read collections are client-readable (`request.auth != null && request.auth.uid == userId`). All client writes are denied — every mutation flows through authenticated, CSRF-checked, rate-limited Next.js API Route Handlers and Server Actions using the Firebase Admin SDK.
- Server-only collections (`_idempotency`, `ai_connections`, `push_subscriptions`, `_rate_limits`) deny both client reads and writes. `audit_logs` permits owner reads only and strictly forbids client create/update/delete.
- `storage.rules` restricts `/receipts/{userId}/{filename}` to owner reads matching `^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(jpg|jpeg|png|webp|pdf)$`, and denies direct client writes (`allow write: if false`). Receipts upload exclusively through `POST /api/finance/receipts` with server-side magic-byte inspection, canonical extensions, `5 MB` cap, and authenticated download via `GET /api/finance/receipts/[...path]`.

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
3. **Strict Zod Argument Validation:** All 69 AI tool schemas validate inputs against strict Zod schemas (using shared `entityIdSchema` for UUIDs and Firestore Auto-IDs) before execution.
4. **Preview-First Confirmation Gate for Mutations:** `auto_apply_mutations` defaults to `false` for all users (`Preview First`). Even if a user explicitly opts into auto-apply for low-risk edits, the server enforces `ALWAYS_CONFIRM_AI_TOOLS` so destructive, financial, purchase-confirmation, wallet/budget, and high-impact preference/schedule mutations always persist a server-side `pending_confirmation` payload in `/users/{uid}/ai_messages/{msgId}` and execute **only** after explicit user confirmation via `POST /api/ai/confirm-action`. Read-only tools run directly.
5. **Auditability:** All AI invocations and confirmed mutations log to `ai_usage_logs` and `audit_logs`.

---

## 5. HTTP, CSP, CSRF, Rate Limiting & Error Handling

- **Security Headers (`src/proxy.ts` + `next.config.ts`):**
  - Per-request CSPRNG **nonce-based `Content-Security-Policy`** (`script-src 'self' 'nonce-...' 'strict-dynamic'`, zero `'unsafe-inline'` scripts) allowing Firebase Auth/Firestore origins (`identitytoolkit.googleapis.com`, `securetoken.googleapis.com`, `*.googleapis.com`, `*.firebaseio.com`, `firebasestorage.googleapis.com`) and `https://www.googletagmanager.com` (incl. `img-src` for GA4/Firebase Analytics beacons). Vercel Live/Toolbar origins (`https://vercel.live`, `https://vercel.com`, `https://assets.vercel.com`, `https://*.pusher.com`, `wss://*.pusher.com`) are restricted strictly to development and preview environments (`NODE_ENV !== "production" || VERCEL_ENV === "preview"`) and excluded in production (Q1). `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.
  - `Strict-Transport-Security` enabled for production HTTPS deployments (`VERCEL_ENV === "production"` or `FORCE_HSTS=1`), without `preload` until all subdomains are verified HTTPS-ready.
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- **CSRF Protection:** State-changing `/api/*` requests verify `Origin` / `Referer` against the configured app origin / request host in `src/lib/security/csrf.ts` alongside `SameSite=Lax` HTTP-only session cookies.
- **Cron Protection:** `/api/cron/notifications` requires header `x-cron-secret` matching server `CRON_SECRET` in every environment (no non-production bypass) using constant-time comparison.
- **Distributed Rate Limiting (`src/lib/security/rate-limit.ts`):** 3-tier pluggable `RateLimitStore`: (1) Upstash Redis REST atomic Lua script, (2) Firestore atomic transaction counter `_rate_limits/{sha256}`, (3) bounded in-memory TTL store strictly in isolated local harness / Vitest / non-prod dev. Production fails closed with HTTP `503` if no shared backend is available or if the backend errors.
- **Safe Error Handling & Security Logging:** Server errors return sanitized messages + correlation IDs; internal database errors or private credentials are never serialized. Failed auth, invalid sessions, CSRF blocks, rate-limit hits, and unauthorized cron attempts emit privacy-safe structured logs using SHA-256 truncated identifier hashes and sanitized fields (never passwords, tokens, cookies, or keys).
- **Web Push SSRF Defense:** Push subscription endpoints are restricted to an allowlist of known Web Push providers, validated against private/loopback/link-local/metadata IP ranges (IPv4 & IPv6 incl. `::ffff:`), checked at connection time via custom `https.Agent` DNS lookup callback, and sent without redirect following.

---

## 6. Data Portability, Account Deletion & PWA Notification Caveats

- **Data Export (`GET /api/export`):** Exports the authenticated user's structured JSON snapshot across all user subcollections and metadata docs with `Cache-Control: private, no-store, max-age=0` and `Pragma: no-cache`, rate limited, raising audit history export to up to 5,000 entries (`auditLogsCount` + `auditLogsHasMore`), while explicitly redacting encrypted BYOK ciphertext/IV/tag fields.
- **Service Worker & Logout Privacy:** `public/sw.js` caches only explicitly allowlisted public static assets, icons, manifest, and `/offline` fallback — authenticated HTML navigation responses are never stored in Cache Storage. Logout always scrubs IndexedDB, non-shell Cache Storage, and user-specific `sessionStorage` markers even offline; account deletion scrubs browser storage only after server confirmation.
- **Account Deletion:** Deletes `/users/{uid}` recursively via `db.recursiveDelete`, removes matching `/notification_jobs` documents, cleans optional Storage receipts, and calls `adminAuth.deleteUser(uid)`.
- **PWA Push & iOS/iPadOS Disclosure:** On iOS/iPadOS, Web Push requires iOS 16.4+ and installing the PWA to the Home Screen via Safari Share → "Add to Home Screen". Notification Center explicitly discloses that PWA Web Push depends on OS background/network policies and is not a guaranteed native alarm clock.


## v3.1 Security & Integrity Controls (Phases 1A–6)

- **Future-Self Letters (Q2/Q3):** Hard server-side lock (`allow read, write: if false;` in `firestore.rules`). Content is encrypted via server-envelope AES-256-GCM (`ENCRYPTION_KEY`) and ciphertext/body is never returned before `reveal_date_local`, never indexed by the Command Palette search index, and never included in AI context.
- **Command Palette Privacy Boundaries:** `/api/command-palette/search-index` excludes transaction notes, `future_letters`, BYOK credentials, audit logs, and raw AI message histories, and strictly enforces `enabled_modules`.
- **Optimistic Concurrency & Offline Conflict Integrity:** `PATCH /api/tasks/[id]` and `PATCH /api/finance/transactions/[id]` validate `expected_updated_at` transactionally and return `409 EDIT_CONFLICT` (`serverVersion`, `clientPatch`, `changedFields`) without mutating wallet balances or silently overwriting data.
- **Savings Transfer Safety:** Savings wallet-to-wallet transfers are online-only, require explicit `confirm_transfer`, execute with reads-before-writes inside `db.runTransaction`, recheck overdraft on every retry (`409 OVERDRAFT_CONFIRM_REQUIRED`), reject same-wallet/currency mismatch (`422`) and archived wallets (`409`), and never auto-repair reconciliation drift on `GET ?reconcile=1`.
- **Focus Timer Isolation:** `ActiveFocusSession` lives solely in `localStorage` (`nyxie_focus_session:<userId>`) with owner validation and full wipe inside `clearOfflineWorkspaceData()` on sign-out.
- **External Staging Gates Still Required:** Deploying `firestore.rules`, `storage.rules`, and `firestore.indexes.json`; configuring Upstash Redis or GCP TTL on `_rate_limits.expiresAt` and `_idempotency.expiresAt`; verifying egress firewall and Vercel Node `24.x`; live OAuth/SMTP/BYOK/Push/Cron smoke checks; running Firebase Emulator rules suite under Node `>=24.12.0` with a clean `firebase-tools` install.
