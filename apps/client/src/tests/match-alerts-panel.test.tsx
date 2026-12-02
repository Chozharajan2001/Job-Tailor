import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MatchAlertsPanel } from "../components/jobs/MatchAlertsPanel";

const alerts = [
  {
    _id: "a1",
    canonicalJobId: {
      _id: "j1",
      jobTitle: "Senior Backend Engineer",
      companyName: "Stripe",
      location: "Remote",
      workType: "remote",
    },
  },
];

describe("MatchAlertsPanel extraction", () => {
  it("renders the inbox with named actions", () => {
    render(
      <MatchAlertsPanel
        alerts={alerts}
        dismissingAll={false}
        onDismissAll={() => {}}
        onView={() => {}}
        onDismiss={() => {}}
        onImport={() => {}}
      />,
    );
    expect(screen.getByText(/match alerts/i)).toBeInTheDocument();
    expect(screen.getByText("Senior Backend Engineer")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /view senior backend engineer/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /import senior backend engineer/i }),
    ).toBeInTheDocument();
  });

  it("wires dismiss-all, view, dismiss and import", () => {
    const onDismissAll = vi.fn();
    const onView = vi.fn();
    const onDismiss = vi.fn();
    const onImport = vi.fn();
    render(
      <MatchAlertsPanel
        alerts={alerts}
        dismissingAll={false}
        onDismissAll={onDismissAll}
        onView={onView}
        onDismiss={onDismiss}
        onImport={onImport}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /dismiss all/i }));
    expect(onDismissAll).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByRole("button", { name: /view senior backend engineer/i }),
    );
    expect(onView).toHaveBeenCalledWith(alerts[0]!.canonicalJobId);
    fireEvent.click(
      screen.getByRole("button", { name: /^dismiss senior backend/i }),
    );
    expect(onDismiss).toHaveBeenCalledWith("a1");
    fireEvent.click(
      screen.getByRole("button", { name: /import senior backend engineer/i }),
    );
    expect(onImport).toHaveBeenCalledWith(alerts[0]!.canonicalJobId, "a1");
  });

  it("shows an empty state with no alerts", () => {
    render(
      <MatchAlertsPanel
        alerts={[]}
        dismissingAll={false}
        onDismissAll={() => {}}
        onView={() => {}}
        onDismiss={() => {}}
        onImport={() => {}}
      />,
    );
    expect(screen.getByText(/no new job matches/i)).toBeInTheDocument();
  });
});
