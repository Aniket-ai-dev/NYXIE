import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const EVIDENCE_DIR = path.join(process.cwd(), "docs", "audit", "evidence");
const BASE = "http://127.0.0.1:3100";

function ensureEvidenceDir() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
}

interface AuditReport {
  consoleErrors: string[];
  pageErrors: string[];
  brokenLinks: string[];
  overflows: Array<{ viewport: string; route: string; scrollWidth: number; innerWidth: number }>;
  smallTouchTargets: Array<{ route: string; count: number; samples: string[] }>;
  demoStages: Array<{ stage: string; status: string; notes: string }>;
  authChecks: Array<{ check: string; status: string; detail: string }>;
  idorChecks: Array<{ route: string; method: string; status: number; isolated: boolean }>;
  csrfChecks: Array<{ check: string; status: number }>;
  storageAudit: {
    localStorageKeys: string[];
    sessionStorageKeys: string[];
    cacheNames: string[];
    cachedAuthPages: string[];
    postLogoutCachedAuthPages: string[];
    indexedDbDatabases: string[];
    secretLeaked: boolean;
  };
  xssMarkerRenderedAsText: boolean;
  paragraphChecks: Array<{ mode: string; createdCount: number; revertedCount?: number; summary: string }>;
}

test.describe("NYXIE Deep QA & Security Audit (Phases 3–8)", () => {
  test("executes isolated fresh-user journey, 10 demo stages, multi-user IDOR, offline privacy, themes, and responsive a11y sweep", async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    ensureEvidenceDir();

    const report: AuditReport = {
      consoleErrors: [],
      pageErrors: [],
      brokenLinks: [],
      overflows: [],
      smallTouchTargets: [],
      demoStages: [],
      authChecks: [],
      idorChecks: [],
      csrfChecks: [],
      storageAudit: {
        localStorageKeys: [],
        sessionStorageKeys: [],
        cacheNames: [],
        cachedAuthPages: [],
        postLogoutCachedAuthPages: [],
        indexedDbDatabases: [],
        secretLeaked: false,
      },
      xssMarkerRenderedAsText: false,
      paragraphChecks: [],
    };

    const runId = Date.now();
    const userAEmail = `audit-a-${runId}@example.com`;
    const userBEmail = `audit-b-${runId}@example.com`;
    const password = "AuditStrongPassword123!";
    const syntheticApiKey = "sk-proj-audit-synthetic-secret-4242";

    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageA = await ctxA.newPage();
    let allowOfflineErr = false;

    pageA.on("pageerror", (e) => report.pageErrors.push(e.message));
    pageA.on("console", (m) => {
      if (m.type() === "error") {
        const t = m.text();
        if (allowOfflineErr && t.includes("net::ERR_INTERNET_DISCONNECTED")) return;
        report.consoleErrors.push(t);
      }
    });

    // Helper for overflow & broken links
    async function checkLayout(p: Page, vpLabel: string, routeLabel: string) {
      const res = await p.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      if (res.scrollWidth > res.innerWidth) {
        report.overflows.push({ viewport: vpLabel, route: routeLabel, ...res });
      }
    }

    // ------------------------------------------------------------------------
    // PHASE 3A: Landing page + keyboard focus + screenshot
    // ------------------------------------------------------------------------
    await pageA.goto(`${BASE}/`);
    await expect(pageA.getByRole("heading", { level: 1 })).toBeVisible();
    await checkLayout(pageA, "desktop-1280", "/");
    await pageA.keyboard.press("Tab");
    const firstFocusedTag = await pageA.evaluate(
      () => document.activeElement?.tagName ?? "NONE"
    );
    report.authChecks.push({
      check: "Landing first Tab focus",
      status: firstFocusedTag !== "BODY" ? "PASS" : "FAIL",
      detail: `Focused <${firstFocusedTag}>`,
    });
    // Check internal links on landing
    const landingHrefs = await pageA.evaluate(() =>
      Array.from(document.querySelectorAll("a[href^='/']")).map((a) =>
        a.getAttribute("href")
      )
    );
    for (const h of new Set(landingHrefs.filter((x): x is string => Boolean(x)))) {
      const resp = await pageA.request.get(`${BASE}${h}`, { maxRedirects: 0 });
      if (resp.status() >= 400) report.brokenLinks.push(`${h} -> ${resp.status()}`);
    }
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "01-landing-desktop.png"),
      fullPage: false,
    });

    // ------------------------------------------------------------------------
    // PHASE 3B: All 10 Demo walkthrough stages
    // ------------------------------------------------------------------------
    await pageA.goto(`${BASE}/demo`);
    await expect(pageA.getByRole("heading", { name: /Learn how NYXIE works/i })).toBeVisible();
    await checkLayout(pageA, "desktop-1280", "/demo");

    const demoTabs = [
      { label: /1\.\s*Overview/i, name: "1. Overview" },
      { label: /2\.\s*Countdown/i, name: "2. Countdown" },
      { label: /3\.\s*Timeline/i, name: "3. Timeline" },
      { label: /4\.\s*Finance/i, name: "4. Finance" },
      { label: /5\.\s*Ration/i, name: "5. Ration checkout" },
      { label: /6\.\s*Routines/i, name: "6. Routines" },
      { label: /7\.\s*Habits/i, name: "7. Habits and Goals" },
      { label: /8\.\s*Nutrition/i, name: "8. Nutrition" },
      { label: /9\.\s*AI/i, name: "9. AI Confirmation Gate" },
      { label: /10\.\s*Offline/i, name: "10. Offline Sync Simulation" },
    ];
    for (const dt of demoTabs) {
      const tab = pageA.getByRole("tab", { name: dt.label });
      const visible = await tab.isVisible().catch(() => false);
      if (visible) {
        await tab.click();
        if (dt.name === "4. Finance") {
          const btn = pageA.getByRole("button", { name: /Log ₹250 Coffee/i });
          if (await btn.isVisible().catch(() => false)) await btn.click();
        }
        if (dt.name === "5. Ration checkout") {
          const btn = pageA.getByRole("button", { name: /Confirm Purchase/i }).first();
          if (await btn.isVisible().catch(() => false)) await btn.click();
        }
        if (dt.name === "9. AI Confirmation Gate") {
          const btn = pageA.getByRole("button", { name: /Confirm & Log/i }).first();
          if (await btn.isVisible().catch(() => false)) await btn.click();
        }
        if (dt.name === "10. Offline Sync Simulation") {
          const offBtn = pageA.getByRole("button", { name: /Go Offline|Simulate Offline/i }).first();
          if (await offBtn.isVisible().catch(() => false)) await offBtn.click();
        }
        report.demoStages.push({ stage: dt.name, status: "PASS", notes: "Tab opened & interacted" });
      } else {
        report.demoStages.push({ stage: dt.name, status: "FAIL", notes: "Tab not visible" });
      }
    }
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "02-demo-desktop.png"),
      fullPage: false,
    });

    // ------------------------------------------------------------------------
    // PHASE 3C: Authentication edge cases (invalid, wrong pass, duplicate, reset, cookies, stale-cookie loop)
    // ------------------------------------------------------------------------
    await pageA.goto(`${BASE}/signup`);
    await pageA.fill('input[name="displayName"]', "Audit User A");
    await pageA.fill('input[name="email"]', userAEmail);
    await pageA.fill('input[name="password"]', password);
    await pageA.getByRole("button", { name: "Create Account" }).click();
    await pageA.waitForURL("**/onboarding");
    report.authChecks.push({
      check: "Fresh email/password signup",
      status: "PASS",
      detail: "Redirected to /onboarding",
    });

    // Cookie attribute inspection
    const cookiesA = await ctxA.cookies(BASE);
    const sessCookieA = cookiesA.find((c) => c.name === "lifeos_local_session");
    report.authChecks.push({
      check: "Session cookie flags (local harness)",
      status: sessCookieA?.httpOnly && sessCookieA?.sameSite === "Lax" ? "PASS" : "FAIL",
      detail: `httpOnly=${sessCookieA?.httpOnly}, sameSite=${sessCookieA?.sameSite}, secure=${sessCookieA?.secure}`,
    });

    // Complete onboarding with Nutrition + AI enabled
    await pageA.getByLabel("Filter timezones").fill("Tokyo");
    await pageA.locator("#timezone").selectOption("Asia/Tokyo");
    await pageA.getByRole("button", { name: /Detect/i }).click();
    await pageA.locator('input[name="mod_nutrition"]').check();
    await pageA.fill('input[name="monthlyBudget"]', "50000");
    await pageA.getByRole("button", { name: /Finish Setup/i }).click();
    await pageA.waitForURL("**/dashboard");

    // Wait for post-signup mascot tour modal and dismiss it cleanly
    const skipBtn = pageA.getByRole("button", { name: /Skip Tour|Skip mascot walkthrough/i }).first();
    await expect(skipBtn).toBeVisible({ timeout: 10_000 });
    await skipBtn.click();
    await expect(pageA.getByText("Welcome to NYXIE")).not.toBeVisible({ timeout: 5_000 });
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "03-dashboard-light-desktop.png"),
      fullPage: false,
    });

    // Check stale cookie redirect loop in fresh browser context
    const staleCtx = await browser.newContext();
    await staleCtx.addCookies([
      { name: "lifeos_local_session", value: "stale.invalidtoken", url: BASE },
    ]);
    const stalePage = await staleCtx.newPage();
    let redirectLoopDetected = false;
    try {
      await stalePage.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 8000 });
    } catch (err) {
      if (String(err).includes("ERR_TOO_MANY_REDIRECTS") || String(err).includes("redirect")) {
        redirectLoopDetected = true;
      }
    }
    report.authChecks.push({
      check: "Stale/invalid cookie visiting /login",
      status: redirectLoopDetected ? "FAIL" : "PASS",
      detail: redirectLoopDetected
        ? "Infinite ERR_TOO_MANY_REDIRECTS loop between /login and /dashboard!"
        : `Landed on ${stalePage.url()}`,
    });
    await staleCtx.close();

    // Check duplicate registration enumeration in fresh context
    const dupCtx = await browser.newContext();
    const dupPage = await dupCtx.newPage();
    await dupPage.goto(`${BASE}/signup`);
    await dupPage.fill('input[name="displayName"]', "Duplicate User");
    await dupPage.fill('input[name="email"]', userAEmail);
    await dupPage.fill('input[name="password"]', password);
    await dupPage.getByRole("button", { name: "Create Account" }).click();
    await dupPage.waitForTimeout(800);
    const dupText = await dupPage.textContent("body");
    report.authChecks.push({
      check: "Duplicate signup email enumeration",
      status: dupText?.includes("already exists") ? "FAIL" : "PASS",
      detail: dupText?.includes("already exists")
        ? 'Reveals "An account with this email already exists."'
        : "Generic response",
    });

    // Wrong password login check
    await dupPage.goto(`${BASE}/login`);
    await dupPage.fill('input[name="email"]', userAEmail);
    await dupPage.fill('input[name="password"]', "WrongPassword999!");
    await dupPage.getByRole("button", { name: "Sign In" }).click();
    await dupPage.waitForTimeout(800);
    const wrongPwText = await dupPage.textContent("body");
    report.authChecks.push({
      check: "Wrong password generic error",
      status: wrongPwText?.includes("Invalid email or password") ? "PASS" : "FAIL",
      detail: "Returns generic Invalid email or password message",
    });

    // Password reset enumeration check
    await dupPage.goto(`${BASE}/reset-password`);
    await dupPage.fill('input[name="email"]', "nonexistent-audit@example.com");
    await dupPage.getByRole("button", { name: /Send Reset Link/i }).click();
    await dupPage.waitForTimeout(600);
    const resetText = await dupPage.textContent("body");
    report.authChecks.push({
      check: "Password reset anti-enumeration",
      status: resetText?.includes("If an account matches") ? "PASS" : "FAIL",
      detail: "Generic success message returned for nonexistent email",
    });

    // Sign up User B for cross-user IDOR tests
    await dupPage.goto(`${BASE}/signup`);
    await dupPage.fill('input[name="displayName"]', "Audit User B");
    await dupPage.fill('input[name="email"]', userBEmail);
    await dupPage.fill('input[name="password"]', password);
    await dupPage.getByRole("button", { name: "Create Account" }).click();
    await dupPage.waitForURL("**/onboarding");
    await dupPage.getByRole("button", { name: /Skip for now/i }).click();
    await dupPage.waitForURL("**/dashboard");

    // ------------------------------------------------------------------------
    // PHASE 4 & 5: User A creates records across ALL modules via real APIs (same origin)
    // including inert XSS marker string to verify safe React text escaping
    // ------------------------------------------------------------------------
    const xssMarker = '<img src=x data-xss="marker"><b>inert</b>';
    const postJson = async (p: Page, endpoint: string, body: unknown, headers: Record<string, string> = {}) => {
      return p.evaluate(
        async ({ url, data, extra }) => {
          const r = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...extra },
            body: JSON.stringify(data),
          });
          return { status: r.status, json: await r.json().catch(() => ({})) };
        },
        { url: endpoint, data: body, extra: headers }
      );
    };

    const walletRes = await postJson(pageA, "/api/finance/wallets", {
      name: "Audit Bank",
      type: "bank",
      currency: "INR",
      opening_balance_minor: 500000,
    });
    const walletId = walletRes.json?.wallet?.id as string;

    const budgetRes = await postJson(pageA, "/api/finance/budgets", {
      name: "Audit Budget",
      period_type: "monthly",
      period_start: "2026-12-01",
      period_end: "2026-12-31",
      total_limit_minor: 200000,
      currency: "INR",
      alert_threshold_pct: 80,
    });
    const budgetId = budgetRes.json?.budget?.id as string;

    // Test spoofed user_id in request body -> must still bind to User A!
    const txRes = await postJson(pageA, "/api/finance/transactions", {
      user_id: "99999999-9999-4999-8999-999999999999",
      wallet_id: walletId,
      budget_id: budgetId,
      type: "expense",
      status: "actual",
      amount_minor: 45000,
      currency: "INR",
      category_name: "Groceries",
      payment_method: "upi",
      merchant_or_title: xssMarker,
      notes: "Audit tx",
      source_module: "manual",
    });
    const txId = txRes.json?.transaction?.id as string;

    // Verify XSS marker renders as escaped text on /finance/transactions (no injected img tag!)
    await pageA.goto(`${BASE}/finance/transactions`);
    const hasInjectedImg = await pageA.evaluate(
      () => document.querySelectorAll('img[data-xss="marker"]').length > 0
    );
    const hasLiteralText = await pageA.evaluate(() =>
      document.body.innerText.includes('<img src=x data-xss="marker">')
    );
    report.xssMarkerRenderedAsText = !hasInjectedImg && hasLiteralText;

    const listRes = await postJson(pageA, "/api/ration/lists", {
      title: "Audit Ration List",
      list_type: "weekly",
      is_template: false,
      target_wallet_id: walletId,
      target_budget_id: budgetId,
    });
    const listId = listRes.json?.list?.id as string;

    const taskRes = await postJson(pageA, "/api/tasks", {
      title: "User A Secret Task",
      priority: "high",
      status: "todo",
      timezone: "Asia/Kolkata",
    });
    const taskId = taskRes.json?.task?.id as string;

    const routineRes = await postJson(pageA, "/api/routines", {
      title: "User A Morning Routine",
      rrule_text: "FREQ=DAILY;INTERVAL=1",
      timezone: "Asia/Kolkata",
      start_time_local: "07:00",
    });
    const routineId = routineRes.json?.routine?.id as string;

    const remRes = await postJson(pageA, "/api/reminders", {
      title: "User A Reminder",
      category: "bill",
      remind_at: new Date(Date.now() + 3600_000).toISOString(),
      timezone: "Asia/Kolkata",
    });
    const remId = remRes.json?.reminder?.id as string;

    const habitRes = await postJson(pageA, "/api/habits", {
      title: "User A Habit",
      tracking_type: "boolean",
      target_value: 1,
      unit_label: "check",
      timezone: "Asia/Kolkata",
    });
    const habitId = habitRes.json?.habit?.id as string;

    const goalRes = await postJson(pageA, "/api/goals", {
      title: "User A Goal",
      category: "financial",
      target_value: 100000,
      current_value: 10000,
      unit_label: "INR",
    });
    const goalId = goalRes.json?.goal?.id as string;

    const recRes = await postJson(pageA, "/api/finance/recurring", {
      title: "User A Rent",
      type: "expense",
      amount_minor: 1500000,
      currency: "INR",
      category_name: "Rent",
      rrule_text: "FREQ=MONTHLY;INTERVAL=1",
      timezone: "Asia/Kolkata",
      next_run_at: new Date(Date.now() + 86400_000).toISOString(),
    });
    const recId = recRes.json?.recurring?.id as string;

    // ------------------------------------------------------------------------
    // PHASE 6: Cross-user IDOR sweep (User B attempts to read/modify/delete User A resources)
    // ------------------------------------------------------------------------
    const idorTargets: Array<{ route: string; method: string; body?: unknown }> = [
      { route: `/api/finance/transactions/${txId}`, method: "GET" },
      { route: `/api/finance/transactions/${txId}`, method: "PATCH", body: { amount_minor: 1 } },
      { route: `/api/finance/transactions/${txId}`, method: "DELETE" },
      { route: `/api/finance/budgets/${budgetId}`, method: "DELETE" },
      { route: `/api/finance/recurring/${recId}`, method: "PATCH", body: { is_active: false } },
      { route: `/api/ration/lists/${listId}`, method: "GET" },
      { route: `/api/ration/lists/${listId}`, method: "DELETE" },
      { route: `/api/ration/lists/${listId}/items`, method: "POST", body: { item_name: "Inject", quantity: 1, unit: "kg", estimated_unit_price_minor: 100 } },
      { route: `/api/ration/lists/${listId}/confirm`, method: "POST", body: { actual_total_minor: 100, currency: "INR" } },
      { route: `/api/tasks/${taskId}`, method: "PATCH", body: { status: "completed" } },
      { route: `/api/tasks/${taskId}`, method: "DELETE" },
      { route: `/api/routines/${routineId}`, method: "PATCH", body: { title: "Hijacked" } },
      { route: `/api/routines/${routineId}`, method: "DELETE" },
      { route: `/api/reminders/${remId}`, method: "PATCH", body: { status: "dismissed" } },
      { route: `/api/reminders/${remId}`, method: "DELETE" },
      { route: `/api/habits/${habitId}`, method: "DELETE" },
      { route: `/api/habits/${habitId}/logs`, method: "POST", body: { log_date_local: "2026-12-31", completed: true, numeric_value: 1, duration_minutes: 0, notes: "" } },
      { route: `/api/goals/${goalId}`, method: "PATCH", body: { current_value: 999999 } },
      { route: `/api/goals/${goalId}`, method: "DELETE" },
    ];

    for (const t of idorTargets) {
      const res = await dupPage.evaluate(
        async ({ url, method, data }) => {
          const r = await fetch(url, {
            method,
            headers: data ? { "Content-Type": "application/json" } : {},
            body: data ? JSON.stringify(data) : undefined,
          });
          return r.status;
        },
        { url: t.route, method: t.method, data: t.body }
      );
      report.idorChecks.push({
        route: t.route.replace(/[0-9a-f-]{36}/, ":id"),
        method: t.method,
        status: res,
        isolated: res === 403 || res === 404,
      });
    }

    // Verify User B export does NOT contain User A's data
    const exportB = await dupPage.evaluate(async () => {
      const r = await fetch("/api/export");
      return { status: r.status, text: await r.text() };
    });
    report.idorChecks.push({
      route: "/api/export (cross-user leak check)",
      method: "GET",
      status: exportB.status,
      isolated: !exportB.text.includes("User A Secret Task") && !exportB.text.includes("Audit Ration List"),
    });

    // Cross-origin CSRF live test on /api/tasks
    const csrfStatus = await pageA.request
      .post(`${BASE}/api/tasks`, {
        headers: {
          Origin: "https://evil.example",
          "Content-Type": "application/json",
        },
        data: { title: "CSRF test" },
      })
      .then((r) => r.status());
    report.csrfChecks.push({ check: "Cross-origin POST /api/tasks", status: csrfStatus });

    await dupCtx.close();

    // ------------------------------------------------------------------------
    // PHASE 4 (AI Vault & Paragraph Schedule Builder)
    // ------------------------------------------------------------------------
    await pageA.goto(`${BASE}/settings/ai`);
    await pageA.fill('input[name="apiKey"]', syntheticApiKey);
    await pageA.getByRole("button", { name: /Save Encrypted Key/i }).click();
    await pageA.waitForTimeout(800);
    const aiDomText = await pageA.textContent("body");
    if (aiDomText?.includes(syntheticApiKey)) {
      report.storageAudit.secretLeaked = true;
    }

    // Check Paragraph Builder with exact prompt (Preview First -> Auto Apply -> Undo All)
    const testPara =
      "I wake up at 6:30 AM, exercise for 30 minutes, drink 2 litres of water, work from 9 AM to 6 PM, buy 5 kg rice and 2 litres milk this weekend, spend ₹500 on groceries, and sleep at 10:30 PM.";
    await pageA.goto(`${BASE}/assistant`);
    await pageA.getByRole("button", { name: /Preview First/i }).click();
    await pageA.getByLabel(/Describe your schedule or updates in a paragraph/i).fill(testPara);
    await pageA.getByRole("button", { name: /Preview Actions/i }).click();
    await expect(pageA.getByText(/awaiting confirmation/i)).toBeVisible({ timeout: 10_000 });
    const previewCount = await pageA.getByRole("button", { name: /Confirm & Save/i }).count();
    report.paragraphChecks.push({
      mode: "preview",
      createdCount: previewCount,
      summary: `${previewCount} pending preview card(s)`,
    });
    await pageA.getByRole("button", { name: /Auto-Apply/i }).click();
    await pageA.getByLabel(/Describe your schedule or updates in a paragraph/i).fill(testPara);
    await pageA.getByRole("button", { name: /Build & Apply Schedule/i }).click();
    await expect(pageA.getByRole("button", { name: /Undo All/i })).toBeVisible({ timeout: 10_000 });
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "04-assistant-schedule-desktop.png"),
      fullPage: false,
    });
    await pageA.getByRole("button", { name: /Undo All/i }).first().click();
    await pageA.waitForTimeout(800);
    const revertedBadges = await pageA.getByText("reverted").count();
    report.paragraphChecks.push({
      mode: "auto+undoAll",
      createdCount: previewCount,
      revertedCount: revertedBadges,
      summary: `${revertedBadges} card(s) reverted`,
    });

    // ------------------------------------------------------------------------
    // PHASE 7: Offline Sync & Client Storage Privacy Audit (incl. Post-Logout Cache!)
    // ------------------------------------------------------------------------
    await pageA.goto(`${BASE}/tasks`);
    await pageA.waitForTimeout(1200); // allow SW to activate/cache if registered
    allowOfflineErr = true;
    await ctxA.setOffline(true);
    await pageA.fill("#task-title", "Audit Offline Task");
    await pageA.getByRole("button", { name: "Add Task" }).click();
    await expect(pageA.getByText(/Audit Offline Task/i)).toBeVisible();

    const preSyncStorage = await pageA.evaluate(async (secret) => {
      const ls = Object.keys(localStorage);
      const ss = Object.keys(sessionStorage);
      const allStr =
        JSON.stringify(Object.values(localStorage)) +
        JSON.stringify(Object.values(sessionStorage));
      const dbs =
        "databases" in indexedDB
          ? (await indexedDB.databases()).map((d) => d.name ?? "")
          : [];
      const cacheNames = "caches" in window ? await caches.keys() : [];
      const cachedAuthPages: string[] = [];
      for (const name of cacheNames) {
        const c = await caches.open(name);
        const reqs = await c.keys();
        for (const r of reqs) {
          const p = new URL(r.url).pathname;
          if (
            ["/dashboard", "/finance", "/finance/transactions", "/tasks", "/settings", "/settings/ai", "/profile"].some(
              (prefix) => p.startsWith(prefix)
            )
          ) {
            cachedAuthPages.push(p);
          }
        }
      }
      return {
        localStorageKeys: ls,
        sessionStorageKeys: ss,
        cacheNames,
        cachedAuthPages: Array.from(new Set(cachedAuthPages)),
        indexedDbDatabases: dbs,
        secretLeaked: allStr.includes(secret),
      };
    }, syntheticApiKey);

    report.storageAudit = {
      ...preSyncStorage,
      postLogoutCachedAuthPages: [],
      secretLeaked: report.storageAudit.secretLeaked || preSyncStorage.secretLeaked,
    };

    await ctxA.setOffline(false);
    allowOfflineErr = false;
    await pageA.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(pageA.getByText(/Synced 1 offline item/i)).toBeVisible({ timeout: 15_000 });

    // ------------------------------------------------------------------------
    // PHASE 8: Desktop / Tablet / Mobile + Dark & High-Contrast Themes + Touch Target Audit
    // ------------------------------------------------------------------------
    const allRoutes = [
      "/dashboard", "/calendar", "/finance", "/finance/budgets", "/finance/transactions",
      "/finance/transactions/new", "/ration", "/ration/products", "/ration/lists",
      "/routines", "/tasks", "/reminders", "/notifications", "/habits", "/goals",
      "/nutrition", "/nutrition/log", "/nutrition/planner", "/assistant", "/profile",
      "/settings", "/settings/ai",
    ];
    for (const vp of [
      { label: "desktop-1280", w: 1280, h: 800 },
      { label: "tablet-768", w: 768, h: 1024 },
      { label: "mobile-375", w: 375, h: 812 },
    ]) {
      await pageA.setViewportSize({ width: vp.w, height: vp.h });
      for (const r of allRoutes) {
        await pageA.goto(`${BASE}${r}`);
        await checkLayout(pageA, vp.label, r);
        if (vp.label === "mobile-375" && ["/dashboard", "/finance", "/tasks", "/ration", "/settings"].includes(r)) {
          const small = await pageA.evaluate(() => {
            const els = Array.from(
              document.querySelectorAll("button, a[href], input, select")
            ).filter((el) => {
              const rect = el.getBoundingClientRect();
              const style = getComputedStyle(el);
              return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
            });
            const hits = els
              .map((el) => {
                const rect = el.getBoundingClientRect();
                return { h: rect.height, w: rect.width, label: (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 30) };
              })
              .filter((x) => x.h < 40 || x.w < 40);
            return { count: hits.length, samples: hits.slice(0, 4).map((x) => `${x.label}(${Math.round(x.w)}x${Math.round(x.h)})`) };
          });
          if (small.count > 0) {
            report.smallTouchTargets.push({ route: r, ...small });
          }
        }
      }
      if (vp.label === "mobile-375") {
        await pageA.goto(`${BASE}/dashboard`);
        await pageA.screenshot({
          path: path.join(EVIDENCE_DIR, "05-dashboard-mobile-375.png"),
          fullPage: false,
        });
      }
      if (vp.label === "tablet-768") {
        await pageA.goto(`${BASE}/dashboard`);
        await pageA.screenshot({
          path: path.join(EVIDENCE_DIR, "06-dashboard-tablet-768.png"),
          fullPage: false,
        });
      }
    }

    // Theme screenshots (Dark & High Contrast)
    await pageA.setViewportSize({ width: 1280, height: 800 });
    await pageA.goto(`${BASE}/settings`);
    await pageA.locator("#themeMode").selectOption("dark");
    await pageA.getByRole("button", { name: "Save Settings" }).click();
    await expect(pageA.getByText(/Preferences and settings saved/i)).toBeVisible({ timeout: 10_000 });
    await pageA.goto(`${BASE}/dashboard`);
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "07-dashboard-dark-desktop.png"),
      fullPage: false,
    });

    await pageA.goto(`${BASE}/settings`);
    await pageA.locator("#themeMode").selectOption("high_contrast");
    await pageA.getByRole("button", { name: "Save Settings" }).click();
    await expect(pageA.getByText(/Preferences and settings saved/i)).toBeVisible({ timeout: 10_000 });
    await pageA.goto(`${BASE}/dashboard`);
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "08-dashboard-high-contrast.png"),
      fullPage: false,
    });

    // Export redaction check
    const exportA = await pageA.evaluate(async () => {
      const r = await fetch("/api/export");
      return {
        status: r.status,
        cacheControl: r.headers.get("cache-control"),
        text: await r.text(),
      };
    });
    if (exportA.text.includes(syntheticApiKey) || exportA.text.includes("encrypted_key")) {
      report.storageAudit.secretLeaked = true;
    }

    // Logout & verify whether SW cached auth pages persist after sign-out!
    await pageA.goto(`${BASE}/profile`);
    await pageA.getByRole("button", { name: "Sign Out" }).click();
    await pageA.waitForURL("**/login");
    const postLogoutCaches = await pageA.evaluate(async () => {
      const found: string[] = [];
      if ("caches" in window) {
        const names = await caches.keys();
        for (const n of names) {
          const c = await caches.open(n);
          for (const r of await c.keys()) {
            const p = new URL(r.url).pathname;
            if (
              ["/dashboard", "/finance", "/finance/transactions", "/tasks", "/settings", "/settings/ai", "/profile"].some(
                (prefix) => p.startsWith(prefix)
              )
            ) {
              found.push(p);
            }
          }
        }
      }
      return Array.from(new Set(found));
    });
    report.storageAudit.postLogoutCachedAuthPages = postLogoutCaches;

    // Re-login & test DELETE account cascade
    await pageA.fill('input[name="email"]', userAEmail);
    await pageA.fill('input[name="password"]', password);
    await pageA.getByRole("button", { name: "Sign In" }).click();
    await pageA.waitForURL("**/dashboard");
    await pageA.goto(`${BASE}/profile`);
    await pageA.fill("#confirmation", "DELETE");
    await pageA.getByRole("button", { name: /Permanently Delete Account/i }).click();
    await pageA.waitForURL(`${BASE}/`);

    // Confirm deleted user cannot sign in again
    await pageA.goto(`${BASE}/login`);
    await pageA.fill('input[name="email"]', userAEmail);
    await pageA.fill('input[name="password"]', password);
    await pageA.getByRole("button", { name: "Sign In" }).click();
    await pageA.waitForTimeout(800);
    const postDelText = await pageA.textContent("body");
    report.authChecks.push({
      check: "Deleted account cannot sign in",
      status: postDelText?.includes("Invalid email or password") ? "PASS" : "FAIL",
      detail: postDelText?.includes("Invalid email or password")
        ? "Rejected deleted credentials cleanly"
        : "Unexpected state after delete",
    });

    fs.writeFileSync(
      path.join(EVIDENCE_DIR, "audit-results.json"),
      JSON.stringify(report, null, 2),
      "utf8"
    );

    await ctxA.close();
    expect(report.idorChecks.every((c) => c.isolated)).toBe(true);
    expect(report.storageAudit.secretLeaked).toBe(false);
    expect(report.xssMarkerRenderedAsText).toBe(true);
  });
});
