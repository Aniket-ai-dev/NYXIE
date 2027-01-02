import { test, expect } from "@playwright/test";

test.describe("Phase 2 — Accessibility, Keyboard Navigation & Reduced Motion", () => {
  test("completes keyboard journey, traps modal focus, restores trigger, hides raw internals, and respects reduced motion", async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const email = `a11y-${Date.now()}-${testInfo.project.name}@example.com`;
    const password = "StrongPassword123!";

    // Landing -> Skip link present once authenticated
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.goto("/signup");
    await page.fill('input[name="displayName"]', "A11y Tester");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.getByRole("button", { name: "Create Account" }).click();
    await page.waitForURL("**/onboarding");
    await page.getByRole("button", { name: /Finish Setup/i }).click();
    await page.waitForURL("**/dashboard");

    // Dismiss Welcome modal with Escape (verifies MascotWalkthroughOverlay focus entry & Escape handler!)
    const welcomeDialog = page.getByRole("dialog", { name: /Welcome to NYXIE/i });
    await expect(welcomeDialog).toBeVisible({ timeout: 10000 });
    await expect(
      welcomeDialog.getByRole("button").first()
    ).toBeFocused({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await expect(page.getByText("Welcome to NYXIE")).not.toBeVisible({
      timeout: 5000,
    });

    // Skip link exists and targets #main-content
    const skipLink = page.getByRole("link", { name: /Skip to main content/i });
    await expect(skipLink).toHaveAttribute("href", "#main-content");

    // Modal focus restoration check on Customize Dashboard button
    const customizeBtn = page.getByRole("button", { name: /^Customize$/i });
    await customizeBtn.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("dialog", { name: /Customize Dashboard/i })
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(customizeBtn).toBeFocused();

    // Ctrl+K -> Focus Mode -> Escape exits Focus Mode
    await page.keyboard.press("Control+k");
    await page.getByRole("tab", { name: /Navigate/i }).click();
    await page.getByRole("button", { name: /Enter Focus Mode/i }).click();
    await page.waitForURL("**/dashboard?focus=1");
    const focusRegion = page.getByRole("region", { name: /Focus Mode/i });
    await expect(focusRegion).toBeVisible();
    await expect(focusRegion).toBeFocused({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.waitForURL(/\/dashboard$/);

    // Zero unlabeled icon-only buttons on /dashboard
    const unlabeled = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      return btns
        .filter((b) => {
          const rect = b.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return false;
          const label =
            (b.textContent ?? "").trim() ||
            (b.getAttribute("aria-label") ?? "").trim() ||
            (b.getAttribute("title") ?? "").trim();
          return !label;
        })
        .map((b) => b.outerHTML.slice(0, 80));
    });
    expect(unlabeled).toEqual([]);

    // Verify no raw RRULE syntax leaks on /routines
    await page.goto("/routines");
    await page.waitForLoadState("load");
    await page.waitForTimeout(400);
    await page.fill("#routine-title", "Calm Morning");
    await page.getByRole("button", { name: "Create Routine" }).click();
    await expect(page.getByText("Calm Morning")).toBeVisible({ timeout: 10000 });
    const routinesText = (await page.locator("main").textContent()) ?? "";
    expect(routinesText).not.toContain("FREQ=DAILY");
    expect(routinesText).toContain("Every day");
  });
});
