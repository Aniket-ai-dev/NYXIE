import { test, expect, type Page } from "@playwright/test";

async function assertZeroOverflow(page: Page, routeLabel: string) {
  const result = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    result.scrollWidth,
    `Horizontal overflow detected on ${routeLabel}: scrollWidth=${result.scrollWidth} > innerWidth=${result.innerWidth}`
  ).toBeLessThanOrEqual(result.innerWidth);
}

async function waitHydrated(page: Page) {
  await page.waitForLoadState("load");
  await page.waitForTimeout(400);
}

test.describe("Personal Life OS — Full 28-Screen & E2E Flow", () => {
  test("completes manual-first lifecycle across finance, ration, routines, lifestyle, offline sync, and all 28 screens", async ({
    page,
    context,
  }, testInfo) => {
    const errors: string[] = [];
    let allowOfflineNetworkErrors = false;
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (
          allowOfflineNetworkErrors &&
          (text.includes("net::ERR_INTERNET_DISCONNECTED") ||
            text.includes("WebKit encountered an internal error") ||
            text.includes("A ServiceWorker intercepted the request and encountered an unexpected error") ||
            text.includes("Failed to load resource"))
        ) {
          return;
        }
        errors.push(`console.error: ${text}`);
      }
    });

    const uniqueSuffix = `${Date.now()}-${testInfo.project.name}`;
    const email = `e2e-${uniqueSuffix}@example.com`;
    const password = "StrongPassword123!";

    // 1. Public screens: Landing, Login, Reset Password, Sign Up
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await assertZeroOverflow(page, "/");
    const landingVertical = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(
      landingVertical.scrollHeight,
      `Landing page / should fit in a single non-scrollable screen: scrollHeight=${landingVertical.scrollHeight} > innerHeight=${landingVertical.innerHeight}`
    ).toBeLessThanOrEqual(landingVertical.innerHeight);

    // Verify demo link in header and test interactive /demo zoom studio
    await expect(page.getByRole("link", { name: /^demo$/i })).toBeVisible();
    await page.goto("/demo");
    await expect(
      page.getByRole("heading", { name: /Learn how NYXIE works/i })
    ).toBeVisible();
    await assertZeroOverflow(page, "/demo");
    await page.getByRole("tab", { name: /4\.\s*Finance/i }).click();
    await page.getByRole("button", { name: /Log ₹250 Coffee/i }).click();
    await expect(page.getByText("₹24,250.00")).toBeVisible();
    await assertZeroOverflow(page, "/demo (zoomed finance)");

    await page.goto("/login");
    await expect(
      page.getByRole("button", { name: /Continue with Google/i })
    ).toBeVisible();
    await assertZeroOverflow(page, "/login");

    await page.goto("/reset-password");
    await assertZeroOverflow(page, "/reset-password");

    await page.goto("/signup");
    await expect(
      page.getByRole("button", { name: /Continue with Google/i })
    ).toBeVisible();
    await assertZeroOverflow(page, "/signup");

    // 2. Sign up new user -> lands on /onboarding
    await page.fill('input[name="displayName"]', "Aarav Test");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.getByRole("button", { name: "Create Account" }).click();
    await page.waitForURL("**/onboarding");
    await assertZeroOverflow(page, "/onboarding");

    // 3. Complete Onboarding (enable Nutrition too so all 28 screens have active modules)
    await page.locator('input[name="mod_nutrition"]').check();
    await page.fill('input[name="monthlyBudget"]', "5000");
    await page.getByRole("button", { name: /Finish Setup/i }).click();
    await page.waitForURL("**/dashboard");
    await assertZeroOverflow(page, "/dashboard");

    // Verify automatic Post-Sign-In Mascot Walkthrough: Welcome -> Less Stressful -> Multi-Page Tour
    await expect(page.getByText("Welcome to NYXIE")).toBeVisible();
    await assertZeroOverflow(page, "/dashboard (mascot welcome)");
    await page.getByRole("button", { name: /^Continue$/i }).click();
    await expect(
      page.getByText(/Let's make your life a little organized and less stressful\./i)
    ).toBeVisible();
    await page.getByRole("button", { name: /Start Mascot Tour/i }).click();
    await expect(page.getByText("Your 7-Day Week Strip")).toBeVisible();
    await assertZeroOverflow(page, "/dashboard (mascot step 1)");

    await page.getByRole("button", { name: /Next Feature/i }).click();
    await page.getByRole("button", { name: /Next Feature/i }).click();
    await page.getByRole("button", { name: /Next Feature/i }).click();
    await page.waitForURL("**/finance");
    await expect(
      page.getByText("Wallets, Budgets & Real Spending")
    ).toBeVisible();
    await assertZeroOverflow(page, "/finance (mascot step 4)");

    // Ensure the Mascot Banner sits strictly above / non-overlapping #wallet-name
    // and that the user can type into #wallet-name directly while guided
    const tourBanner = page.getByRole("region", { name: /Mascot Walkthrough/i });
    const walletInput = page.locator("#wallet-name");
    await expect(tourBanner).toBeVisible();
    await expect(walletInput).toBeVisible();
    const bannerBox = await tourBanner.boundingBox();
    const walletBox = await walletInput.boundingBox();
    expect(bannerBox).not.toBeNull();
    expect(walletBox).not.toBeNull();
    expect(walletBox!.y).toBeGreaterThanOrEqual(
      bannerBox!.y + bannerBox!.height - 1
    );
    await walletInput.fill("Unblocked Test");
    await expect(walletInput).toHaveValue("Unblocked Test");
    await walletInput.fill("");

    await page
      .getByRole("button", { name: /Skip mascot walkthrough/i })
      .first()
      .click();
    await page.goto("/dashboard");
    await waitHydrated(page);
    await expect(page.getByText("Welcome to NYXIE")).not.toBeVisible();

    // Verify manual replay via Interactive Guide
    await page.getByRole("button", { name: /Interactive Guide/i }).click();
    await expect(page.getByText("Welcome to NYXIE")).toBeVisible();
    await page.getByRole("button", { name: /^Skip Tour$/i }).click();
    await expect(page.getByText("Welcome to NYXIE")).not.toBeVisible();

    // 4. Finance: Create Wallet (₹5,000), Budget (₹5,000), Actual Expense (₹450) -> ₹4,550 remaining
    await page.goto("/finance");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/finance");
    await page.fill("#wallet-name", "Primary UPI");
    await page.fill("#wallet-opening", "5000");
    await page.getByRole("button", { name: "Add Wallet" }).click();
    await expect(page.getByText("Primary UPI")).toBeVisible();

    await page.goto("/finance/budgets");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/finance/budgets");
    await page.fill("#budget-name", "December Household");
    await page.fill("#budget-limit", "5000");
    await page.getByRole("button", { name: "Create Budget" }).click();
    await expect(page.getByText("December Household")).toBeVisible();

    await page.goto("/finance/transactions/new");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/finance/transactions/new");
    await page.fill("#amountMajor", "450");
    await page.fill("#merchant_or_title", "Fresh Produce");
    await page.getByRole("button", { name: /Confirm & Save Transaction/i }).click();
    await page.waitForURL("**/finance/transactions");
    await assertZeroOverflow(page, "/finance/transactions");
    await expect(page.getByText("Fresh Produce")).toBeVisible();

    // Verify ₹4,550.00 remaining on Budgets screen
    await page.goto("/finance/budgets");
    await expect(page.getByText("₹4,550.00")).toBeVisible();

    // Edit screen check
    await page.goto("/finance/transactions");
    await page.getByRole("link", { name: "Edit" }).first().click();
    await page.waitForURL("**/edit");
    await assertZeroOverflow(page, "/finance/transactions/[id]/edit");

    // 5. Ration: Product Catalogue -> Shopping List -> List Detail -> Purchase Confirmation
    await page.goto("/ration/products");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/ration/products");
    await page.fill("#prod-name", "Basmati Rice");
    await page.fill("#prod-price", "140");
    await page.getByRole("button", { name: "Add to Catalogue" }).click();
    await expect(page.getByText("Basmati Rice")).toBeVisible();

    await page.goto("/ration/lists");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/ration/lists");
    await page.fill("#list-title", "December Ration");
    await page.getByRole("button", { name: "Create List" }).click();
    await page.waitForURL("**/ration/lists/*");
    const listUrl = page.url();
    await waitHydrated(page);
    await assertZeroOverflow(page, "/ration/lists/[id]");

    await page.fill("#item-name", "Toor Dal");
    await page.fill("#item-price", "150");
    await page.getByRole("button", { name: "Add Item to List" }).click();
    await expect(page.getByText("Toor Dal")).toBeVisible();

    await page.goto(`${listUrl}/confirm`);
    await waitHydrated(page);
    await assertZeroOverflow(page, "/ration/lists/[id]/confirm");
    await page.getByRole("button", { name: /Confirm Purchase/i }).click();
    await page.waitForURL(listUrl);
    await expect(page.getByText(/Confirmed Actual/i)).toBeVisible();

    await page.goto("/ration");
    await assertZeroOverflow(page, "/ration");

    // Verify shopping list deletion via UI
    await page.goto("/ration/lists");
    await waitHydrated(page);
    await page.fill("#list-title", "Temp Grocery List");
    await page.getByRole("button", { name: "Create List" }).click();
    await page.waitForURL("**/ration/lists/*");
    await waitHydrated(page);
    await page.getByRole("button", { name: "Delete Temp Grocery List" }).click();
    await page
      .getByRole("button", { name: "Confirm delete Temp Grocery List" })
      .click();
    await page.waitForURL("**/ration/lists");
    await expect(page.getByText("Temp Grocery List")).not.toBeVisible();

    // 6. Routines, Tasks, Calendar, Reminders, Notifications
    await page.goto("/routines");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/routines");
    await page.fill("#routine-title", "Morning Focus");
    await page.getByRole("button", { name: "Create Routine" }).click();
    await expect(page.getByText("Morning Focus")).toBeVisible();

    await page.goto("/tasks");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/tasks");
    await page.fill("#task-title", "Submit Electricity Meter");
    await page.getByRole("button", { name: "Add Task" }).click();
    await expect(page.getByText("Submit Electricity Meter")).toBeVisible();

    // Test offline task draft -> IndexedDB queue -> online replay
    allowOfflineNetworkErrors = true;
    await context.setOffline(true);
    await page.fill("#task-title", "Offline Drafted Errand");
    await page.getByRole("button", { name: "Add Task" }).click();
    await expect(page.getByText(/Offline Drafted Errand/i)).toBeVisible();

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.getByText(/Synced 1 offline item/i)).toBeVisible({
      timeout: 15000,
    });
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("Offline Drafted Errand")).toBeVisible();
    allowOfflineNetworkErrors = false;

    await page.goto("/calendar");
    await assertZeroOverflow(page, "/calendar");

    await page.goto("/reminders");
    await assertZeroOverflow(page, "/reminders");

    await page.goto("/notifications");
    await assertZeroOverflow(page, "/notifications");
    await expect(page.getByText(/iOS \/ iPadOS Note/i)).toBeVisible();

    // 7. Nutrition (3 screens), Habits, Goals, AI Assistant (manual mode), AI Config, Profile, Settings, Update Password
    await page.goto("/nutrition");
    await assertZeroOverflow(page, "/nutrition");
    await page.goto("/nutrition/planner");
    await assertZeroOverflow(page, "/nutrition/planner");
    await page.goto("/nutrition/log");
    await assertZeroOverflow(page, "/nutrition/log");

    await page.goto("/habits");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/habits");
    await page.fill("#habit-title", "Morning Walk");
    await page.getByRole("button", { name: "Create Habit" }).click();
    await expect(page.getByText("Morning Walk")).toBeVisible();

    await page.goto("/goals");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/goals");
    await page.fill("#goal-title", "Emergency Reserve");
    await page.getByRole("button", { name: "Create Goal" }).click();
    await expect(page.getByText("Emergency Reserve")).toBeVisible();

    await page.goto("/assistant");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/assistant");
    await expect(page.getByText(/Manual Mode Active/i)).toBeVisible();

    // FIX-004: Fresh accounts default to Preview First; explicitly switch to Auto-Apply
    await expect(
      page.getByRole("button", { name: /Preview Actions/i })
    ).toBeVisible();
    await page.getByRole("button", { name: /Auto-Apply/i }).click();

    // Paragraph schedule auto-apply + cross-module creation + Undo All
    await page
      .getByLabel(/Describe your schedule or updates in a paragraph/i)
      .fill(
        "Morning routine from 6:30 to 7:00 AM: breathwork 15 mins, stretching 15 mins. Buy 2kg oats and 1 litre milk for weekly groceries."
      );
    await page
      .getByRole("button", { name: /Build & Apply Schedule/i })
      .click();
    await expect(page.getByRole("button", { name: /Undo All/i })).toBeVisible({
      timeout: 10000,
    });
    await assertZeroOverflow(page, "/assistant (applied schedule)");
    await page.goto("/routines");
    await expect(page.getByText("Morning routine")).toBeVisible();
    await page.goto("/assistant");
    await page.getByRole("button", { name: /Undo All/i }).click();
    await expect(page.getByText("reverted").first()).toBeVisible({
      timeout: 10000,
    });

    await page.goto("/settings/ai");
    await assertZeroOverflow(page, "/settings/ai");

    await page.goto("/profile");
    await expect(
      page.getByRole("button", { name: /^All Modules$/i })
    ).toHaveCount(0);
    await expect(
      page.locator('button[title="All Modules & Navigation"]')
    ).toHaveCount(0);
    if (testInfo.project.name.startsWith("desktop-")) {
      await expect(
        page
          .getByLabel("Primary sidebar navigation")
          .getByRole("link", { name: "Settings" })
      ).toBeVisible();
    } else {
      await expect(
        page.getByRole("button", { name: "More workspace modules" })
      ).toBeVisible();
    }
    await assertZeroOverflow(page, "/profile");

    await page.goto("/settings");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/settings");

    // Verify full IANA timezone selector & Theme Mode live preview + persistence across reload
    await page.getByLabel("Filter timezones").fill("Tokyo");
    await page.locator("#timezone").selectOption("Asia/Tokyo");
    await page.locator("#themeMode").selectOption("dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: "Save Settings" }).click();
    await expect(
      page.getByText(/Preferences and settings saved/i)
    ).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(600);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("#timezone")).toHaveValue("Asia/Tokyo");
    const darkBg = await page.evaluate(
      () => getComputedStyle(document.body).backgroundColor
    );
    expect(darkBg).toBe("rgb(19, 19, 24)");
    await assertZeroOverflow(page, "/settings (dark theme)");

    // Switch to High Contrast and confirm persistence on /dashboard
    await page.locator("#themeMode").selectOption("high_contrast");
    await page.getByRole("button", { name: "Save Settings" }).click();
    await expect(
      page.getByText(/Preferences and settings saved/i)
    ).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(600);
    await page.goto("/dashboard");
    await expect(page.locator("html")).toHaveAttribute(
      "data-theme",
      "high_contrast"
    );
    await expect(page.getByText("Asia/Tokyo").first()).toBeVisible();
    await assertZeroOverflow(page, "/dashboard (high_contrast theme)");

    // Restore light theme before completing remaining flows
    await page.goto("/settings");
    await waitHydrated(page);
    await page.locator("#themeMode").selectOption("light");
    await page.getByRole("button", { name: "Save Settings" }).click();
    await expect(
      page.getByText(/Preferences and settings saved/i)
    ).toBeVisible({ timeout: 10000 });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.waitForTimeout(500);

    await page.goto("/update-password");
    await assertZeroOverflow(page, "/update-password");

    // 8. Clear All Saved Data from Profile while preserving login session
    await page.goto("/profile");
    await waitHydrated(page);
    await assertZeroOverflow(page, "/profile (before clear)");

    await page.fill("#clear-confirmation", "NOPE");
    await page.getByRole("button", { name: "Clear All Saved Data" }).click();
    await expect(page.getByText(/Type "CLEAR" exactly/i)).toBeVisible();

    await page.fill("#clear-confirmation", "CLEAR");
    await page.getByRole("button", { name: "Clear All Saved Data" }).click();
    await expect(
      page.getByText(/All saved workspace data, history, audit logs/i)
    ).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(600);
    await assertZeroOverflow(page, "/profile (after clear)");

    // Confirm user remains authenticated and previously saved items are gone
    await page.goto("/habits");
    await expect(page.getByText("Morning Walk")).not.toBeVisible();
    await assertZeroOverflow(page, "/habits (after clear)");

    await page.goto("/goals");
    await expect(page.getByText("Emergency Reserve")).not.toBeVisible();
    await assertZeroOverflow(page, "/goals (after clear)");

    expect(errors).toEqual([]);
  });
});
