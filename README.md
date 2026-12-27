# Personal Life OS (Antigravity Edition)

A calm, editorial, mobile-first Progressive Web App (PWA) unifying **personal finance & budgeting**, **monthly ration & grocery planning**, **optional food & nutrition tracking**, **daily routines (RFC 5545 `RRULE`)**, **tasks & calendar**, **reminders & Web Push notifications**, **habits & personal goals**, and an **optional BYOK AI personal assistant**.

**Manual-First Promise:** Every core feature works 100% manually without connecting an AI API key or paying for AI services.

---

## 1. Architecture & Stack Highlights

- **Frontend:** Next.js 16.5.3 (App Router, Turbopack), React 19.3.1, TypeScript 6.0.3 (`strict: true`), Tailwind CSS v4.3.5, Lucide icons, Motion, React Hook Form + Zod, Recharts, `date-fns` + `date-fns-tz`, `rrule`.
- **Database, Auth & Security:** Firebase Authentication (HTTP-only session cookies via `firebase-admin`) + Cloud Firestore (`/users/{uid}/...` subcollections + `/notification_jobs` queue) + `firestore.rules` & `storage.rules` + composite indexes in `firestore.indexes.json`.
- **Monetary & Time Safety:** All money stored and calculated as safe integer minor units (`*_minor`, paise/cents—never floating point); all timestamps stored in UTC ISO-8601 and converted to the user's IANA timezone at presentation/recurrence projection.
- **API Mutation Boundary:**
  - **Next.js Route Handlers (`/api/*`)** with `Idempotency-Key` headers handle all offline-syncable and duplicate-sensitive mutations via atomic Firestore transactions.
  - **Next.js Server Actions** handle strictly online-only flows (Auth, Onboarding, Settings, Notification Preferences, BYOK encrypted AI key management, Account Deletion).
- **Offline Support:** First-party Service Worker (`public/sw.js`) + IndexedDB (`dexie`) sync queue (`src/lib/offline/sync-engine.ts`) replaying queued drafts cleanly on reconnect.
- **Optional BYOK AI:** OpenAI, Google Gemini, and Anthropic adapters via Vercel AI SDK (`ai@7.1.20`), encrypted at rest with **AES-256-GCM** (`ENCRYPTION_KEY`) and guarded by explicit user confirmation previews before any database mutation.

See full documentation in:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/DATABASE.md](docs/DATABASE.md)
- [docs/SECURITY.md](docs/SECURITY.md)
- [docs/DEVELOPMENT_PROGRESS.md](docs/DEVELOPMENT_PROGRESS.md)

---

## 2. Local Installation & Quickstart

```bash
npm install
cp .env.example .env.local
```

Generate a 32-byte hex `ENCRYPTION_KEY` and `CRON_SECRET` for `.env.local`:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Run in local development (connects to Cloud Firestore + Firebase Auth when Firebase env vars are set, OR automatically uses the local dev harness when Firebase env vars are omitted in development/test):
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Configurable Branding
Update `src/lib/config.ts` or set `NEXT_PUBLIC_APP_NAME` and `NEXT_PUBLIC_APP_SHORT_NAME` in `.env.local` to customize the application name, theme tokens, and defaults globally.

---

## 3. Firebase & Scheduled Notifications Setup (Spark Free Tier)

1. Create a free project in the [Firebase Console](https://console.firebase.google.com/) (Spark plan, `$0/mo`, no billing required).
2. Enable **Authentication → Sign-in method → Email/Password**.
3. Create a **Cloud Firestore** database in production mode, then deploy `firestore.rules` and `firestore.indexes.json`:
   ```bash
   npx firebase-tools login
   npx firebase-tools use <YOUR_FIREBASE_PROJECT_ID>
   npx firebase-tools deploy --only firestore:rules,firestore:indexes
   ```
   *(If upgrading to Blaze for Cloud Storage receipts, also deploy `storage.rules` and set `FIREBASE_STORAGE_BUCKET`.)*
4. Add Firebase Web App (`NEXT_PUBLIC_FIREBASE_*`) and Service Account Admin SDK (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`) credentials to `.env.local` and your hosting environment variables.
5. Schedule minute-level notification dispatch cleanly without Blaze Cloud Functions by creating a free **Cloudflare Workers Cron Trigger** (`* * * * *`) sending `POST https://<your-domain>/api/cron/notifications` with header `x-cron-secret: <CRON_SECRET>`.

---

## 4. Web Push (VAPID) & iOS/iPadOS PWA Notes

Generate VAPID keys:
```bash
npx web-push generate-vapid-keys
```
Add `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT="mailto:you@example.com"` to your environment variables.

- **iOS / iPadOS:** Users must first tap Safari **Share → Add to Home Screen** (iOS 16.4+) and open the installed Home Screen app before requesting push notification permissions.
- **Delivery Expectations:** Web Push notifications depend on OS battery optimization and network availability; do not rely on PWA push as a guaranteed native alarm clock.

---

## 5. Free-Tier vs. Optional Cost Breakdown

- **Free Libraries ($0):** Next.js, React, Tailwind CSS, Lucide, Motion, RHF, Zod, Recharts, `date-fns`, `rrule`, Dexie, `web-push`, `firebase`, `firebase-admin`, Vercel AI SDK, Vitest, Playwright.
- **Free Infrastructure ($0 within Spark quotas):** Vercel Hobby (or Cloudflare Pages) + Firebase Spark (Auth 50k MAU + Cloud Firestore 1 GiB / 50k reads / 20k writes daily) + Cloudflare Workers Cron Triggers for `/api/cron/notifications`.
- **Optional User-Paid Costs:** BYOK AI usage on your own OpenAI / Google Gemini / Anthropic account (only incurred if you enable AI and add your own key), custom domain name, or Firebase Blaze / Vercel Pro if scaling beyond free quotas or enabling Firebase Storage buckets.

---

## 6. Verification & Testing Commands

```bash
npx tsc --noEmit        # Strict TypeScript type checking
npm run lint            # ESLint + Next.js + React purity & a11y rules
npm run test:unit       # Vitest unit & API integration tests
npm run build           # Production Next.js Turbopack build
npm run test:e2e        # Playwright E2E across desktop (1280x800) and mobile (375x812)
```
