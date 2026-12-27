import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
  BrutalPromoBanner,
  Button,
  DarkBentoCard,
  EmptyState,
  PastelCard,
  SegmentedControl,
  StatusBanner,
  StripedProgressBar,
} from "@/components/ui/primitives";
import {
  DifficultyStars,
  HighlighterSwatch,
  NeoAvatar,
} from "@/components/ui/neo-artwork";
import { WeekStripCalendar } from "@/components/dashboard/WeekStripCalendar";
import { HeroCountdownCard } from "@/components/dashboard/HeroCountdownCard";
import {
  HandDrawnCircleLoop,
  HandDrawnMultiUnderline,
  NyxeMiniBadge,
  NyxePortalMascot,
} from "@/components/landing/LandingArtwork";
import { LandingTopBar } from "@/components/landing/LandingTopBar";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";

const mockRouterReplace = vi.fn();
const mockRouterRefresh = vi.fn();
const mockSignInWithPopup = vi.fn();
const mockSignInWithRedirect = vi.fn();
const mockGetRedirectResult = vi.fn();
const mockGetFirebaseClientAuth = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockRouterReplace,
    refresh: mockRouterRefresh,
    push: vi.fn(),
    back: vi.fn(),
  }),
}));

vi.mock("@/lib/firebase/client", () => ({
  getFirebaseClientAuth: () => mockGetFirebaseClientAuth(),
}));

vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class {
    setCustomParameters = vi.fn();
  },
  signInWithPopup: (...args: unknown[]) => mockSignInWithPopup(...args),
  signInWithRedirect: (...args: unknown[]) => mockSignInWithRedirect(...args),
  getRedirectResult: (...args: unknown[]) => mockGetRedirectResult(...args),
}));

beforeEach(() => {
  mockRouterReplace.mockReset();
  mockRouterRefresh.mockReset();
  mockSignInWithPopup.mockReset();
  mockSignInWithRedirect.mockReset();
  mockGetRedirectResult.mockReset().mockResolvedValue(null);
  mockGetFirebaseClientAuth.mockReset().mockReturnValue({ app: {} });
});

describe("Neo-Brutalist UI primitives & components", () => {
  it("renders accessible buttons, status banners, promo banners, and empty states", () => {
    render(
      <div>
        <Button>Save Entry</Button>
        <StatusBanner tone="success" message="Saved cleanly" />
        <BrutalPromoBanner
          title="Invite or Log Expense"
          action={<Button size="sm">Log Now</Button>}
        />
        <EmptyState
          title="No items yet"
          description="Create your first item manually."
        />
      </div>
    );

    expect(screen.getByRole("button", { name: "Save Entry" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Saved cleanly");
    expect(screen.getByText("Invite or Log Expense")).toBeInTheDocument();
    expect(screen.getByText("No items yet")).toBeInTheDocument();
  });

  it("renders PastelCard, DarkBentoCard, SegmentedControl, and StripedProgressBar", () => {
    const onChange = vi.fn();
    render(
      <div>
        <PastelCard tone="lavender" href="/tasks" actionLabel="Open Tasks">
          <span>Urgent Design Review</span>
        </PastelCard>
        <DarkBentoCard>
          <span>Task Statistics</span>
        </DarkBentoCard>
        <SegmentedControl
          value="card"
          onChange={onChange}
          options={[
            { value: "card", label: "Card" },
            { value: "block", label: "Block" },
            { value: "table", label: "Table" },
          ]}
        />
        <StripedProgressBar valuePct={67} />
      </div>
    );

    expect(screen.getByText("Urgent Design Review")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Tasks" })).toHaveAttribute(
      "href",
      "/tasks"
    );
    expect(screen.getByText("Task Statistics")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Block" }));
    expect(onChange).toHaveBeenCalledWith("block");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "67");
    expect(screen.getByText("67%")).toBeInTheDocument();
  });

  it("renders NeoAvatar, DifficultyStars, HighlighterSwatch, WeekStripCalendar, and HeroCountdownCard", () => {
    const onSelectDay = vi.fn();
    const initialNowMs = Date.UTC(2026, 11, 26, 10, 0, 0);
    const targetIso = new Date(
      initialNowMs + (1 * 24 * 60 + 2 * 60 + 15) * 60_000
    ).toISOString();

    render(
      <div>
        <NeoAvatar displayName="Sepideh Yazdi" />
        <DifficultyStars rating={3} />
        <HighlighterSwatch />
        <WeekStripCalendar
          todayLocal="2026-12-26"
          selectedDay="2026-12-26"
          onSelectDay={onSelectDay}
          eventDates={["2026-12-26"]}
        />
        <HeroCountdownCard
          displayName="Sepideh Yazdi"
          initialNowMs={initialNowMs}
          focus={{
            id: "hero-1",
            sourceId: "t1",
            kind: "task",
            title: "Design challenge 5",
            subtitle: "Category: Personal",
            badgeLabel: "@personal",
            targetIso,
            starRating: 4,
            metaLeft: "3 open tasks",
            metaRight: "27 Dec, 12:15",
            href: "/tasks",
            canCompleteDirect: true,
          }}
        />
      </div>
    );

    expect(
      screen.getByLabelText("Priority 3 out of 5 stars")
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Priority 4 out of 5 stars")
    ).toBeInTheDocument();
    expect(screen.getByText("Design challenge 5")).toBeInTheDocument();
    expect(screen.getByText("01")).toBeInTheDocument();
    expect(screen.getByText("02")).toBeInTheDocument();
    expect(screen.getByText("15")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /I'm Done!/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Select 2026-12-25" }));
    expect(onSelectDay).toHaveBeenCalledWith("2026-12-25");
  });

  it("renders NYXIE Sovit-inspired landing topbar and mascot artwork", () => {
    render(
      <div>
        <LandingTopBar isSignedIn={false} />
        <NyxeMiniBadge />
        <HandDrawnCircleLoop />
        <HandDrawnMultiUnderline />
        <NyxePortalMascot />
      </div>
    );

    expect(screen.getByText("NYXIE")).toBeInTheDocument();
    expect(screen.getByText("Daily Life Stack")).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: /NYXIE mascot waving from portal/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /get started/i })).toHaveAttribute(
      "href",
      "/signup"
    );
  });

  it("renders Google photo in NeoAvatar and falls back to inline SVG on image error", () => {
    render(
      <NeoAvatar
        displayName="Aarav Sharma"
        avatarUrl="https://lh3.googleusercontent.com/a/test-avatar"
      />
    );

    const img = screen.getByRole("img", { name: "Aarav Sharma avatar" });
    expect(img).toHaveAttribute(
      "src",
      "https://lh3.googleusercontent.com/a/test-avatar"
    );
    fireEvent.error(img);
    expect(
      screen.queryByRole("img", { name: "Aarav Sharma avatar" })
    ).not.toBeInTheDocument();
  });

  it("renders GoogleSignInButton disabled state and handles popup auth + errors", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true, redirectTo: "/onboarding" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    try {
      const { rerender } = render(<GoogleSignInButton enabled={false} />);
      const disabledBtn = screen.getByRole("button", {
        name: /Continue with Google/i,
      });
      expect(disabledBtn).toBeDisabled();

      mockSignInWithPopup.mockResolvedValueOnce({
        user: { getIdToken: vi.fn().mockResolvedValue("google-id-token-1234567890") },
      });

      rerender(<GoogleSignInButton enabled={true} />);
      const activeBtn = screen.getByRole("button", {
        name: /Continue with Google/i,
      });
      expect(activeBtn).toBeEnabled();
      fireEvent.click(activeBtn);

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledWith(
          "/api/auth/session",
          expect.objectContaining({
            method: "POST",
            body: JSON.stringify({ idToken: "google-id-token-1234567890" }),
          })
        );
        expect(mockRouterReplace).toHaveBeenCalledWith("/onboarding");
      });

      // Popup cancelled shows status banner
      mockSignInWithPopup.mockRejectedValueOnce({
        code: "auth/popup-closed-by-user",
      });
      rerender(<GoogleSignInButton key="retry" enabled={true} />);
      fireEvent.click(
        screen.getByRole("button", { name: /Continue with Google/i })
      );
      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent(
          /Google sign-in was cancelled/i
        );
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
