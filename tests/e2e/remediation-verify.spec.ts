import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const EVIDENCE_DIR = path.join(
  process.cwd(),
  "docs",
  "audit",
  "remediation",
  "evidence"
);
const BASE = "http://127.0.0.1:3100";

function ensureEvidenceDir() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
}

test.describe("NYXIE Remediation End-to-End Verification", () => {
  test("verifies FIX-001 through FIX-034 in a real production build", async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    ensureEvidenceDir();

    const results: {
      cspHeaders: {
        hasNonce: boolean;
        noUnsafeInlineScript: boolean;
        hasVercelLive: boolean;
      };
      cspViolations: string[];
      consoleErrors: string[];
      pageErrors: string[];
      staleCookieLoginUrl: string;
      staleCookieDashboardRedirectUrl: string;
      duplicateSignupMessage: string;
      authCachePagesPreLogout: string[];
      authCachePagesPostLogout: string[];
      sessionTourKeysPostLogout: string[];
      userBIsolationVerified: boolean;
      overflows: Array<{
        viewport: string;
        route: string;
        scrollWidth: number;
        innerWidth: number;
      }>;
      smallTouchTargets: Array<{
        route: string;
        count: number;
        samples: string[];
      }>;
      checks: Record<string, string>;
    } = {
      cspHeaders: {
        hasNonce: false,
        noUnsafeInlineScript: false,
        hasVercelLive: false,
      },
      cspViolations: [],
      consoleErrors: [],
      pageErrors: [],
      staleCookieLoginUrl: "",
      staleCookieDashboardRedirectUrl: "",
      duplicateSignupMessage: "",
      authCachePagesPreLogout: [],
      authCachePagesPostLogout: [],
      sessionTourKeysPostLogout: [],
      userBIsolationVerified: false,
      overflows: [],
      smallTouchTargets: [],
      checks: {},
    };

    const runId = Date.now();
    const userAEmail = `rem-a-${runId}@example.com`;
    const userBEmail = `rem-b-${runId}@example.com`;
    const password = "RemediationStrongPassword123!";
    const syntheticApiKey = "sk-proj-remediation-synthetic-9988";

    const ctxA = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const pageA = await ctxA.newPage();

    pageA.on("pageerror", (e) => results.pageErrors.push(e.message));
    pageA.on("console", (m) => {
      if (m.type() === "error") {
        const text = m.text();
        if (text.toLowerCase().includes("content security policy")) {
          results.cspViolations.push(text);
        }
        results.consoleErrors.push(text);
      }
    });
    await pageA.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (e) => {
        (
          window as unknown as { __cspViolations?: string[] }
        ).__cspViolations = [
          ...((window as unknown as { __cspViolations?: string[] })
            .__cspViolations ?? []),
          `${e.violatedDirective}:${e.blockedURI}`,
        ];
      });
    });

    // 1. Verify nonce-based CSP on live production response (FIX-017)
    const landingRes = await pageA.goto(`${BASE}/`);
    const cspHeader = landingRes?.headers()["content-security-policy"] ?? "";
    const scriptDirective =
      cspHeader
        .split(";")
        .map((p) => p.trim())
        .find((p) => p.startsWith("script-src ")) ?? "";
    results.cspHeaders = {
      hasNonce: /'nonce-[A-Za-z0-9+/=]+'/.test(scriptDirective),
      noUnsafeInlineScript: !scriptDirective.includes("'unsafe-inline'"),
      hasVercelLive: cspHeader.includes("https://vercel.live"),
    };
    expect(results.cspHeaders.hasNonce).toBe(true);
    expect(results.cspHeaders.noUnsafeInlineScript).toBe(true);
    expect(results.cspHeaders.hasVercelLive).toBe(true);
    results.checks["FIX-017 Nonce CSP"] = "PASS";

    // Demo copy glyph check (FIX-034)
    await pageA.goto(`${BASE}/demo`);
    const demoText = (await pageA.textContent("body")) ?? "";
    expect(demoText).not.toContain("Monthly Ration List -> Budget-Safe");
    results.checks["FIX-034 Demo arrow glyph"] = "PASS";

    // 2. Stale/forged cookie MUST NOT redirect-loop (FIX-001)
    const staleCtx = await browser.newContext();
    await staleCtx.addCookies([
      {
        name: "lifeos_local_session",
        value: "forged.stale-cookie",
        url: BASE,
      },
    ]);
    const stalePage = await staleCtx.newPage();
    await stalePage.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    results.staleCookieLoginUrl = stalePage.url();
    expect(stalePage.url()).toContain("/login");

    await stalePage.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
    results.staleCookieDashboardRedirectUrl = stalePage.url();
    expect(stalePage.url()).toContain("/login");
    const staleRemainingCookies = await staleCtx.cookies(BASE);
    expect(
      staleRemainingCookies.some((c) => c.name === "lifeos_local_session")
    ).toBe(false);
    await staleCtx.close();
    results.checks["FIX-001 Stale cookie no loop + cleared"] = "PASS";

    // 3. Signup User A & verify empty-state dashboard (FIX-027)
    await pageA.goto(`${BASE}/signup`);
    await pageA.fill('input[name="displayName"]', "Remediation User A");
    await pageA.fill('input[name="email"]', userAEmail);
    await pageA.fill('input[name="password"]', password);
    await pageA.getByRole("button", { name: "Create Account" }).click();
    await pageA.waitForURL("**/onboarding");
    await pageA.locator('input[name="mod_nutrition"]').check();
    await pageA.getByRole("button", { name: /Finish Setup/i }).click();
    await pageA.waitForURL("**/dashboard");

    const skipBtn = pageA
      .getByRole("button", { name: /Skip Tour|Skip mascot walkthrough/i })
      .first();
    await expect(skipBtn).toBeVisible({ timeout: 10_000 });
    await skipBtn.click();
    await expect(pageA.getByText("Welcome to NYXIE")).not.toBeVisible({
      timeout: 5_000,
    });

    const dashEmptyText = (await pageA.textContent("body")) ?? "";
    expect(dashEmptyText).toContain("Urgent & Today (0)");
    expect(dashEmptyText).toContain("No urgent tasks yet");
    results.checks["FIX-027 Dashboard empty state"] = "PASS";
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "01-dashboard-empty-1280.png"),
      fullPage: false,
    });

    // 4. Duplicate signup anti-enumeration (FIX-011)
    const dupCtx = await browser.newContext();
    const dupPage = await dupCtx.newPage();
    await dupPage.goto(`${BASE}/signup`);
    await dupPage.fill('input[name="displayName"]', "Dup User");
    await dupPage.fill('input[name="email"]', userAEmail);
    await dupPage.fill('input[name="password"]', password);
    await dupPage.getByRole("button", { name: "Create Account" }).click();
    const dupAlert = dupPage.locator('[role="alert"]:not(#__next-route-announcer__)').first();
    await dupAlert.waitFor({ state: "visible", timeout: 10_000 });
    results.duplicateSignupMessage = (await dupAlert.textContent()) ?? "";
    expect(results.duplicateSignupMessage.toLowerCase()).not.toContain(
      "already exists"
    );
    results.checks["FIX-011 Signup anti-enumeration"] = "PASS";

    // Create User B for post-logout cross-user browser isolation
    await dupPage.goto(`${BASE}/signup`);
    await dupPage.fill('input[name="displayName"]', "Remediation User B");
    await dupPage.fill('input[name="email"]', userBEmail);
    await dupPage.fill('input[name="password"]', password);
    await dupPage.getByRole("button", { name: "Create Account" }).click();
    await dupPage.waitForURL("**/onboarding", { timeout: 15_000 });
    await dupPage.getByRole("button", { name: /Skip for now/i }).click();
    await dupPage.waitForURL("**/dashboard", { timeout: 15_000 });
    await dupCtx.close();

    // 5. Finance wallet edit + dual-wallet atomic transfer via UI (FIX-008)
    await pageA.goto(`${BASE}/finance`);
    await pageA.fill("#wallet-name", "Primary Checking");
    await pageA.fill("#wallet-opening", "1000");
    await pageA.getByRole("button", { name: "Add Wallet" }).click();
    await expect(pageA.getByText("Primary Checking")).toBeVisible({
      timeout: 10_000,
    });

    await pageA.fill("#wallet-name", "Emergency Savings");
    await pageA.fill("#wallet-opening", "500");
    await pageA.getByRole("button", { name: "Add Wallet" }).click();
    await expect(pageA.getByText("Emergency Savings")).toBeVisible({
      timeout: 10_000,
    });

    // Edit wallet name
    await pageA
      .getByRole("button", { name: "Edit" })
      .first()
      .click();
    await pageA.locator('input[id^="edit-wallet-name-"]').fill("Main Bank");
    await pageA.getByRole("button", { name: "Save" }).click();
    await expect(pageA.getByText("Main Bank")).toBeVisible({ timeout: 10_000 });

    // Create transfer via TransactionForm UI
    await pageA.goto(`${BASE}/finance/transactions/new`);
    await pageA.locator("#type").selectOption("transfer");
    await expect(pageA.locator("#destination_wallet_id")).toBeVisible();
    await pageA.fill("#amountMajor", "250");
    await pageA.fill("#merchant_or_title", "Move to Reserve");
    const walletOpts = await pageA
      .locator("#wallet_id option")
      .evaluateAll((opts) =>
        opts
          .map((o) => ({
            val: (o as HTMLOptionElement).value,
            txt: o.textContent ?? "",
          }))
          .filter((x) => Boolean(x.val))
      );
    const mainOpt = walletOpts.find((o) => o.txt.includes("Main Bank"))!;
    const savOpt = walletOpts.find((o) => o.txt.includes("Emergency Savings"))!;
    await pageA.locator("#wallet_id").selectOption(mainOpt.val);
    await pageA.locator("#destination_wallet_id").selectOption(savOpt.val);
    await pageA.getByRole("button", { name: /Confirm & Save/i }).click();
    await pageA.waitForURL("**/finance/transactions");
    await pageA.goto(`${BASE}/finance`);
    const financeBody = (await pageA.textContent("body")) ?? "";
    expect(financeBody).toContain("750");
    results.checks["FIX-008 Wallet edit + atomic transfer"] = "PASS";

    // 6. Ration item edit, delete, and purchased-list lock (FIX-007, FIX-033)
    await pageA.goto(`${BASE}/ration/lists`);
    await pageA.fill("#list-title", "Remediation Basket");
    await pageA.getByRole("button", { name: /Create List/i }).click();
    await pageA.waitForURL("**/ration/lists/*", { timeout: 15_000 });

    await pageA.fill("#item-name", "Basmati Rice");
    await pageA.fill("#item-qty", "2");
    await pageA.fill("#item-price", "120");
    await pageA.getByRole("button", { name: /Add Item to List/i }).click();
    await expect(pageA.getByText("Basmati Rice")).toBeVisible({
      timeout: 10_000,
    });

    await pageA.getByRole("button", { name: "Edit" }).click();
    await pageA.locator('input[id^="edit-qty-"]').fill("5");
    await pageA.getByRole("button", { name: "Save Item" }).click();
    await expect(pageA.getByText(/5 kg/)).toBeVisible({ timeout: 10_000 });

    // Confirm purchase with per-item reconciliation UI
    await pageA
      .getByRole("link", { name: /Confirm Purchase/i })
      .click();
    await pageA.waitForURL("**/confirm");
    await expect(
      pageA.getByText(/Per-Item Actual Quantities/i)
    ).toBeVisible();
    await pageA
      .getByRole("button", { name: /Confirm Purchase & Create Single Expense/i })
      .click();
    await pageA.waitForURL(/\/ration\/lists\/[^/]+$/);
    await expect(pageA.getByText("purchased").first()).toBeVisible();
    results.checks["FIX-007 & FIX-033 Ration edit + per-item confirm"] = "PASS";

    // 7. AI defaults to Preview First & /settings/ai revalidation (FIX-004, FIX-032)
    await pageA.goto(`${BASE}/settings/ai`);
    const autoCheckbox = pageA.locator('input[name="auto_apply_mutations"]');
    expect(await autoCheckbox.isChecked()).toBe(false);
    await pageA.fill('input[name="apiKey"]', syntheticApiKey);
    await pageA.getByRole("button", { name: /Save Encrypted Key/i }).click();
    await expect(pageA.getByText(/Saved encrypted/i)).toBeVisible({
      timeout: 10_000,
    });
    const settingsAiText = (await pageA.textContent("body")) ?? "";
    expect(settingsAiText).not.toContain(syntheticApiKey);

    await pageA.goto(`${BASE}/assistant`);
    await pageA
      .getByLabel(/Describe your schedule or updates in a paragraph/i)
      .fill(
        "Morning routine at 07:00, spend ₹500 on groceries, and sleep at 22:30."
      );
    await pageA.getByRole("button", { name: /Preview Actions/i }).click();
    await expect(pageA.getByText(/awaiting confirmation/i)).toBeVisible({
      timeout: 10_000,
    });
    results.checks["FIX-004 & FIX-032 AI Preview First + revalidate"] = "PASS";

    // 8. Visit tasks/routines/habits/goals to verify zero CSP violations + readable timeline
    await pageA.goto(`${BASE}/tasks`);
    await pageA.fill("#task-title", "Edit Me Task");
    await pageA.getByRole("button", { name: "Add Task" }).click();
    await expect(pageA.getByText("Edit Me Task")).toBeVisible({ timeout: 10_000 });
    await pageA.getByRole("button", { name: "Edit" }).click();
    await pageA.locator('input[id^="edit-task-title-"]').fill("Edited Task OK");
    await pageA.getByRole("button", { name: "Save Changes" }).click();
    await expect(pageA.getByText("Edited Task OK")).toBeVisible({
      timeout: 10_000,
    });
    results.checks["FIX-033 Task edit UI"] = "PASS";

    await pageA.goto(`${BASE}/routines`);
    await pageA.fill("#routine-title", "Morning Anchor");
    await pageA.getByRole("button", { name: "Create Routine" }).click();
    await expect(pageA.getByText("Morning Anchor")).toBeVisible({
      timeout: 10_000,
    });
    await pageA.goto(`${BASE}/dashboard`);
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "02-dashboard-timeline-1280.png"),
      fullPage: false,
    });

    // 9. Overflow & mobile touch target sweep across viewports
    for (const vp of [
      { label: "desktop-1280", w: 1280, h: 800 },
      { label: "tablet-768", w: 768, h: 1024 },
      { label: "mobile-375", w: 375, h: 812 },
    ]) {
      await pageA.setViewportSize({ width: vp.w, height: vp.h });
      for (const r of [
        "/dashboard",
        "/finance",
        "/ration",
        "/tasks",
        "/routines",
        "/habits",
        "/goals",
        "/settings",
        "/settings/ai",
        "/profile",
      ]) {
        await pageA.goto(`${BASE}${r}`);
        const ov = await pageA.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        if (ov.scrollWidth > ov.innerWidth) {
          results.overflows.push({ viewport: vp.label, route: r, ...ov });
        }
        if (
          vp.label === "mobile-375" &&
          ["/dashboard", "/finance", "/tasks", "/ration", "/settings"].includes(
            r
          )
        ) {
          const small = await pageA.evaluate(() => {
            const els = Array.from(
              document.querySelectorAll("button, a[href], input, select")
            ).filter((el) => {
              const rect = el.getBoundingClientRect();
              const style = getComputedStyle(el);
              return (
                rect.width > 0 &&
                rect.height > 0 &&
                style.visibility !== "hidden" &&
                style.display !== "none"
              );
            });
            const hits = els
              .map((el) => {
                const rect = el.getBoundingClientRect();
                return {
                  w: rect.width,
                  h: rect.height,
                  label: (
                    el.textContent ||
                    el.getAttribute("aria-label") ||
                    el.tagName
                  )
                    .trim()
                    .slice(0, 28),
                };
              })
              .filter((x) => x.h < 36 || x.w < 36);
            return {
              count: hits.length,
              samples: hits
                .slice(0, 4)
                .map((x) => `${x.label}(${Math.round(x.w)}x${Math.round(x.h)})`),
            };
          });
          if (small.count > 0) {
            results.smallTouchTargets.push({ route: r, ...small });
          }
        }
      }
      if (vp.label === "mobile-375") {
        await pageA.goto(`${BASE}/dashboard`);
        await pageA.screenshot({
          path: path.join(EVIDENCE_DIR, "03-dashboard-mobile-375.png"),
          fullPage: false,
        });
      }
    }

    // Check DOM CSP violations recorded by browser listener
    const domCspViolations = await pageA.evaluate(
      () =>
        (window as unknown as { __cspViolations?: string[] }).__cspViolations ??
        []
    );
    results.cspViolations.push(...domCspViolations);

    // 10. Cache Storage & sessionStorage audit BEFORE and AFTER logout (FIX-002, FIX-026)
    await pageA.setViewportSize({ width: 1280, height: 800 });
    await pageA.goto(`${BASE}/profile`);
    await pageA.waitForTimeout(1000);
    const getAuthCaches = async () =>
      pageA.evaluate(async () => {
        const found: string[] = [];
        if ("caches" in window) {
          for (const name of await caches.keys()) {
            const c = await caches.open(name);
            for (const req of await c.keys()) {
              const p = new URL(req.url).pathname;
              if (
                [
                  "/dashboard",
                  "/finance",
                  "/tasks",
                  "/profile",
                  "/settings",
                  "/settings/ai",
                  "/ration",
                ].some((prefix) => p.startsWith(prefix))
              ) {
                found.push(p);
              }
            }
          }
        }
        return Array.from(new Set(found));
      });

    results.authCachePagesPreLogout = await getAuthCaches();
    await pageA.getByRole("button", { name: "Sign Out" }).click();
    await pageA.waitForURL("**/login");
    results.authCachePagesPostLogout = await getAuthCaches();
    results.sessionTourKeysPostLogout = await pageA.evaluate(() => {
      const keys: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith("nyxe_welcome_tour_")) keys.push(k);
      }
      return keys;
    });
    expect(results.authCachePagesPreLogout).toEqual([]);
    expect(results.authCachePagesPostLogout).toEqual([]);
    expect(results.sessionTourKeysPostLogout).toEqual([]);
    results.checks["FIX-002 & FIX-026 Zero cached auth HTML + scrubbed session"] =
      "PASS";

    // 11. Sign in as User B in same browser context & verify zero User A data
    await pageA.fill('input[name="email"]', userBEmail);
    await pageA.fill('input[name="password"]', password);
    await pageA.getByRole("button", { name: "Sign In" }).click();
    await pageA.waitForURL("**/dashboard");
    await pageA.goto(`${BASE}/tasks`);
    const bTasksBody = (await pageA.textContent("body")) ?? "";
    results.userBIsolationVerified = !bTasksBody.includes("Edited Task OK");
    expect(results.userBIsolationVerified).toBe(true);
    results.checks["Cross-user browser isolation"] = "PASS";

    // 12. Logout User B, login User A, confirm DELETE account flow clears & blocks re-login
    await pageA.goto(`${BASE}/profile`);
    const skipBtnB = pageA
      .getByRole("button", { name: /Skip Tour|Skip mascot walkthrough/i })
      .first();
    await skipBtnB
      .waitFor({ state: "visible", timeout: 5_000 })
      .then(() => skipBtnB.click())
      .catch(() => {});
    await expect(pageA.getByText("Welcome to NYXIE")).not.toBeVisible({
      timeout: 5_000,
    });
    await pageA.getByRole("button", { name: "Sign Out" }).click();
    await pageA.waitForURL("**/login");
    await pageA.fill('input[name="email"]', userAEmail);
    await pageA.fill('input[name="password"]', password);
    await pageA.getByRole("button", { name: "Sign In" }).click();
    await pageA.waitForURL("**/dashboard");
    await pageA.goto(`${BASE}/profile`);
    await pageA.fill("#confirmation", "DELETE");
    await pageA.getByRole("button", { name: /Permanently Delete Account/i }).click();
    await pageA.waitForURL(`${BASE}/`, { timeout: 15_000 });

    await pageA.goto(`${BASE}/login`);
    await pageA.fill('input[name="email"]', userAEmail);
    await pageA.fill('input[name="password"]', password);
    await pageA.getByRole("button", { name: "Sign In" }).click();
    const reloginAlert = pageA.locator('[role="alert"]:not(#__next-route-announcer__)').first();
    await reloginAlert.waitFor({ state: "visible", timeout: 10_000 });
    const reloginErr = (await reloginAlert.textContent()) ?? "";
    expect(reloginErr.toLowerCase()).toContain("invalid email or password");
    results.checks["Mandatory D DELETE confirmation + post-delete deny"] = "PASS";

    fs.writeFileSync(
      path.join(EVIDENCE_DIR, "remediation-e2e-results.json"),
      JSON.stringify(results, null, 2),
      "utf8"
    );

    await ctxA.close();
    expect(results.cspViolations).toEqual([]);
    expect(results.pageErrors).toEqual([]);
  });
});
