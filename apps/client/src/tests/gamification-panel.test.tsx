import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GamificationPanelView } from "../components/gamification/GamificationPanel";
import type { GamificationSummary } from "../hooks/useGamification";

const enabled: GamificationSummary = {
  enabled: true,
  optOut: false,
  settings: { optOut: false, dailyGoals: { tailored: 2, applied: 1 } },
  seasonId: "2026-Q4",
  seasonPoints: 140,
  lifetimePoints: 320,
  streak: 3,
  today: { tailored: 1, applied: 0, points: 10 },
  badges: [
    {
      badgeId: "first-tailoring",
      label: "First Tailoring",
      tier: "bronze",
      earnedAt: "2026-12-28T10:00:00.000Z",
    },
  ],
  nextBadge: {
    badgeId: "applications-ten",
    label: "Ten Applications",
    tier: "silver",
    current: 2,
    target: 10,
  },
};

describe("GamificationPanelView (#22)", () => {
  it("shows points, streak, today's goal progress and the next badge", () => {
    render(<GamificationPanelView summary={enabled} />);
    expect(screen.getByText(/your progress/i)).toBeInTheDocument();
    expect(screen.getByText("140")).toBeInTheDocument();
    expect(screen.getByText(/season points/i)).toBeInTheDocument();
    expect(screen.getByText("320")).toBeInTheDocument();
    expect(screen.getByText(/lifetime points/i)).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText(/day streak/i)).toBeInTheDocument();

    expect(screen.getByLabelText(/tailored today/i)).toHaveAttribute(
      "aria-valuenow",
      "1",
    );
    expect(screen.getByLabelText(/tailored today/i)).toHaveAttribute(
      "aria-valuemax",
      "2",
    );
    expect(screen.getByLabelText(/applied today/i)).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
    expect(
      screen.getByLabelText(/next badge: ten applications/i),
    ).toHaveAttribute("aria-valuenow", "2");
    expect(screen.getByText(/first tailoring/i)).toBeInTheDocument();
  });

  it("renders goal-off copy instead of a bar when a daily goal is 0", () => {
    render(
      <GamificationPanelView
        summary={{
          ...enabled,
          settings: {
            optOut: false,
            dailyGoals: { tailored: 0, applied: 0 },
          },
        }}
      />,
    );
    expect(
      screen.getByText(/tailored today: 1 \(no daily goal set\)/i),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/tailored today/i)).not.toBeInTheDocument();
  });

  it("renders nothing when the layer is opted out", () => {
    const { container } = render(
      <GamificationPanelView
        summary={{ ...enabled, enabled: false, optOut: true }}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("one-click opt-out fires the callback", () => {
    const onOptOut = vi.fn();
    render(<GamificationPanelView summary={enabled} onOptOut={onOptOut} />);
    fireEvent.click(screen.getByText(/turn off progress/i));
    expect(onOptOut).toHaveBeenCalledTimes(1);
  });
});
