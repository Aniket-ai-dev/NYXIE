import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { AppShell } from "@/components/layout/AppShell";
import type { EnabledModulesMap } from "@/types/database";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
  }),
}));

vi.mock("@/components/pwa/OfflineSyncBanner", () => ({
  OfflineSyncBanner: () => null,
}));

const ALL_MODULES: EnabledModulesMap = {
  finance: true,
  ration: true,
  routine: true,
  habits: true,
  goals: true,
  nutrition: true,
  ai: true,
};

describe("AppShell navigation controls", () => {
  it("omits desktop All Modules and All Modules & Navigation triggers while exposing Settings in the dock and keeping mobile More", () => {
    render(
      <AppShell
        userId="user-test-1"
        displayName="Nora"
        enabledModules={ALL_MODULES}
        welcomeTourCompleted
      >
        <div>Dashboard Content</div>
      </AppShell>
    );

    expect(
      screen.queryByRole("button", { name: /All Modules/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Open all modules directory/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTitle("All Modules & Navigation")
    ).not.toBeInTheDocument();

    const sidebar = screen.getByLabelText("Primary sidebar navigation");
    expect(
      within(sidebar).getByRole("link", { name: "Habits" })
    ).toHaveAttribute("href", "/habits");
    expect(
      within(sidebar).getByRole("link", { name: "Goals" })
    ).toHaveAttribute("href", "/goals");
    expect(
      within(sidebar).getByRole("link", { name: "Nutrition" })
    ).toHaveAttribute("href", "/nutrition");
    expect(
      within(sidebar).getByRole("link", { name: "AI Assistant" })
    ).toHaveAttribute("href", "/assistant");
    expect(
      within(sidebar).getByRole("link", { name: "Settings" })
    ).toHaveAttribute("href", "/settings");

    const mobileMore = screen.getByRole("button", {
      name: "More workspace modules",
    });
    expect(mobileMore).toBeInTheDocument();
    fireEvent.click(mobileMore);
    expect(screen.getByText("Workspace Modules")).toBeInTheDocument();
  }, 15000);
});
