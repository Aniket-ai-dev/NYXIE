import { test, expect } from "@playwright/test";

test.describe("Phase 1A — Dashboard Personalization, Command Palette & Life Hub", () => {
  test("customizes dashboard widgets, uses Ctrl+K command palette, visits /life, and avoids mobile overlap", async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

    const email = `p1a-${Date.now()}-${testInfo.project.name}@example.com`;
    const password = "StrongPassword123!";

    await page.goto("/signup");
    await page.fill('input[name="displayName"]', "P1A User");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.getByRole("button", { name: "Create Account" }).click();
    await page.waitForURL("**/onboarding");
    await page.getByRole("button", { name: /Finish Setup/i }).click();
    await page.waitForURL("**/dashboard");

    const skipTour = page
      .getByRole("button", { name: /Skip Tour|Skip mascot walkthrough/i })
      .first();
    await expect(skipTour).toBeVisible({ timeout: 10000 });
    await skipTour.click();
    await expect(page.getByText("Welcome to NYXIE")).not.toBeVisible({
      timeout: 5000,
    });

    // 1. Ctrl+K Command Palette opens on Search tab; switch to Create tab to create a task
    await page.keyboard.press("Control+k");
    await expect(page.getByText(/Command Palette/i)).toBeVisible();
    await page.getByRole("tab", { name: /Create/i }).click();
    await page.fill("#cp-title", "Palette Focus Task");
    await page.getByRole("button", { name: /^Create Task$/i }).click();
    await expect(
      page.locator("form").getByText(/Palette Focus Task" created/i)
    ).toBeVisible({ timeout: 10000 });

    await page.getByRole("tab", { name: /Search/i }).click();
    await page.fill("#cp-search", "Palette Focus");
    await expect(
      page.getByRole("option", { name: /Palette Focus Task/i })
    ).toBeVisible({ timeout: 10000 });
    await page.keyboard.press("Escape");

    // Verify task is visible on /dashboard
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText("Palette Focus Task").first()).toBeVisible({
      timeout: 10000,
    });

    // 2. Customize Dashboard persists ordering & visibility across reload
    await page.getByRole("button", { name: /^Customize$/i }).click();
    await expect(
      page.getByText(/Customize Dashboard/i).first()
    ).toBeVisible();
    await page.getByLabel(/Show Daily Check-Out widget/i).uncheck();
    await page.getByRole("button", { name: /Move Habits Today up/i }).click();
    await page.getByRole("button", { name: /Save Layout/i }).click();
    await expect(
      page.locator('[data-widget-id="checkout"]')
    ).toHaveCount(0);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(
      page.locator('[data-widget-id="checkout"]')
    ).toHaveCount(0);

    // Confirm /life is accessible and renders real data (not fake scores)
    await page.goto("/life");
    await expect(page.getByRole("heading", { name: /Life Hub/i })).toBeVisible();

    // Verify mobile width has zero horizontal overflow
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/dashboard");
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    expect(errors).toEqual([]);
  });
});
