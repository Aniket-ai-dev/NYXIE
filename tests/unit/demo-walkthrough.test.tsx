import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { DemoStudioClient } from "@/components/demo/DemoStudioClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: vi.fn(),
    refresh: vi.fn(),
    push: vi.fn(),
    back: vi.fn(),
  }),
}));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn();
});

describe("NYXIE Interactive Demo & Zoom Walkthrough", () => {
  it("steps through zoom modules and executes connected interactive sandbox actions", () => {
    const initialNowMs = Date.UTC(2026, 11, 27, 9, 0, 0);
    render(<DemoStudioClient initialNowMs={initialNowMs} isSignedIn={false} />);

    expect(screen.getAllByText("Step 1 / 10").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("0/10 Tried")).toBeInTheDocument();

    // Jump to Finance step & log a ₹250 Coffee expense
    fireEvent.click(screen.getByRole("tab", { name: /4\.\s*Finance/i }));
    expect(screen.getAllByText("Step 4 / 10").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("₹24,500.00")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Log ₹250 Coffee/i }));
    expect(screen.getByText("₹24,250.00")).toBeInTheDocument();
    expect(screen.getByText("1/10 Tried")).toBeInTheDocument();

    // Jump to Ration step & confirm purchase -> deducts from Finance wallet cleanly
    fireEvent.click(screen.getByRole("tab", { name: /5\.\s*Ration/i }));
    expect(screen.getAllByText("Step 5 / 10").length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: /Confirm Purchase/i }));
    expect(screen.getAllByText(/Confirmed Actual/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("₹23,320.00")).toBeInTheDocument();

    // Jump to AI Gate step & confirm AI draft proposal
    fireEvent.click(screen.getByRole("tab", { name: /9\.\s*AI Gate/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Simulate AI Draft Proposal/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Confirm Draft & Log ₹400/i })
    );
    expect(
      screen.getByText(/₹400\.00 Pharmacy expense added to Finance ledger/i)
    ).toBeInTheDocument();

    // Jump to Offline Sync step & replay queued task
    fireEvent.click(screen.getByRole("tab", { name: /10\.\s*Offline & Start/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /1\. Simulate Going Offline/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /2\. Save Offline Task Draft/i })
    );
    fireEvent.click(
      screen.getByRole("button", { name: /3\. Go Online & Auto-Sync/i })
    );
    expect(
      screen.getByText(/Synced 1 offline item\(s\)/i)
    ).toBeInTheDocument();

    // Reset restores initial state cleanly
    fireEvent.click(screen.getByRole("button", { name: /Reset Demo/i }));
    expect(screen.getAllByText("Step 1 / 10").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("0/10 Tried")).toBeInTheDocument();
  }, 15_000);
});
