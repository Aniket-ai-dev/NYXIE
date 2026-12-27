import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  MascotWalkthroughBanner,
  MascotWalkthroughOverlay,
  MascotWalkthroughProvider,
} from "@/components/tour/MascotWalkthroughOverlay";
import type { EnabledModulesMap } from "@/types/database";

let mockPathname = "/dashboard";
const mockRouterPush = vi.fn((href: string) => {
  mockPathname = href;
});

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({
    push: mockRouterPush,
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
  }),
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

beforeEach(() => {
  mockPathname = "/dashboard";
  mockRouterPush.mockClear();
  sessionStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn();
});

describe("Post-Sign-In Non-Blocking Mascot Walkthrough", () => {
  it("renders Welcome -> Calm modal, switches to in-flow MascotWalkthroughBanner across routes, collapses inline, and persists", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true, completed: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    try {
      render(
        <MascotWalkthroughProvider
          userId="user-tour-1"
          displayName="Aarav Sharma"
          enabledModules={ALL_MODULES}
          welcomeTourCompleted={false}
        >
          <main>
            <MascotWalkthroughBanner />
            <div data-tour-step="week-strip">Week Strip Target</div>
            <div data-tour-step="hero-countdown">Countdown Target</div>
            <div data-tour-step="timeline">Timeline Target</div>
          </main>
          <MascotWalkthroughOverlay />
        </MascotWalkthroughProvider>
      );

      // Beat 1: Welcome to NYXIE
      await waitFor(() => {
        expect(screen.getByText("Welcome to NYXIE")).toBeInTheDocument();
        expect(screen.getByText(/Hi Aarav!/i)).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));

      // Beat 2: Calm mission statement
      await waitFor(() => {
        expect(
          screen.getByText(
            /Let's make your life a little organized and less stressful\./i
          )
        ).toBeInTheDocument();
      });

      fireEvent.click(
        screen.getByRole("button", { name: /Start Mascot Tour/i })
      );

      // Feature Step 1 in non-blocking inline banner
      await waitFor(() => {
        expect(screen.getByText("Your 7-Day Week Strip")).toBeInTheDocument();
      });

      // Advance into Finance (/finance)
      fireEvent.click(screen.getByRole("button", { name: /Next Feature/i }));
      expect(screen.getByText("Live Focus Countdown")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /Next Feature/i }));
      expect(
        screen.getByText("Unified Timeline & Activity Stats")
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /Next Feature/i }));
      expect(mockRouterPush).toHaveBeenCalledWith("/finance");
      expect(
        screen.getByText("Wallets, Budgets & Real Spending")
      ).toBeInTheDocument();

      // Inline collapse & expand keeps workspace visible without fixed overlays
      fireEvent.click(
        screen.getByRole("button", { name: /Minimize mascot guide/i })
      );
      expect(
        screen.getByText(/Step 4\/13: Wallets, Budgets & Real Spending/i)
      ).toBeInTheDocument();

      fireEvent.click(
        screen.getByRole("button", { name: /Expand Mascot Guide/i })
      );
      expect(
        screen.getByText("Wallets, Budgets & Real Spending")
      ).toBeInTheDocument();

      // Skip persists completion to backend API
      fireEvent.click(
        screen.getByRole("button", { name: /Skip mascot walkthrough/i })
      );
      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          "/api/profile/welcome-tour",
          expect.objectContaining({
            method: "POST",
            body: JSON.stringify({ completed: true }),
          })
        );
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("stays idle when already completed, filters disabled modules, and replays on event", async () => {
    render(
      <MascotWalkthroughProvider
        userId="user-tour-2"
        displayName="Maya"
        enabledModules={{
          ...ALL_MODULES,
          nutrition: false,
          habits: false,
        }}
        welcomeTourCompleted={true}
      >
        <MascotWalkthroughBanner />
        <MascotWalkthroughOverlay />
      </MascotWalkthroughProvider>
    );

    expect(screen.queryByText("Welcome to NYXIE")).not.toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new CustomEvent("nyxe:start-tour"));
    });

    await waitFor(() => {
      expect(screen.getByText("Welcome to NYXIE")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /^Continue$/i }));
    const startTourBtn = await screen.findByRole("button", {
      name: /Start Mascot Tour/i,
    });
    fireEvent.click(startTourBtn);

    // 13 total minus 2 disabled (habits, nutrition) = 11 steps
    await waitFor(() => {
      expect(screen.getByText(/Step 1 \/ 11/i)).toBeInTheDocument();
    });
  });
});
