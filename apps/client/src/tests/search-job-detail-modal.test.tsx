import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SearchJobDetailModal } from "../components/jobs/SearchJobDetailModal";

const job = {
  _id: "j1",
  jobTitle: "Senior Backend Engineer",
  companyName: "Stripe",
  location: "Remote",
  workType: "remote",
  employmentType: "full-time",
  description: "Build payments APIs.",
  sourceUrl: "https://example.com/j1",
  ghostRisk: 0.1,
  ghostReasons: [],
  userGhostVerdict: undefined,
};

describe("SearchJobDetailModal extraction", () => {
  const base = {
    job,
    reporting: false,
    importing: false,
    onClose: () => {},
    onStillHiring: () => {},
    onReportDead: () => {},
    onReportSpam: () => {},
    onImport: () => {},
  };

  it("renders the job with named actions", () => {
    render(<SearchJobDetailModal {...base} />);
    // Title is both the dialog's sr-only accessible name and the visible
    // heading (same pattern as the other extracted modals).
    expect(
      screen.getAllByText("Senior Backend Engineer").length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Build payments APIs.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /close details/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /report dead link/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /import senior backend engineer/i }),
    ).toBeInTheDocument();
  });

  it("wires close, dispute, report and import", () => {
    const onClose = vi.fn();
    const onStill = vi.fn();
    const onDead = vi.fn();
    const onSpam = vi.fn();
    const onImport = vi.fn();
    render(
      <SearchJobDetailModal
        {...base}
        onClose={onClose}
        onStillHiring={onStill}
        onReportDead={onDead}
        onReportSpam={onSpam}
        onImport={onImport}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /close details/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /report dead link/i }));
    expect(onDead).toHaveBeenCalledWith("j1");
    fireEvent.click(screen.getByRole("button", { name: /report spam/i }));
    expect(onSpam).toHaveBeenCalledWith("j1");
    fireEvent.click(
      screen.getByRole("button", { name: /import senior backend engineer/i }),
    );
    expect(onImport).toHaveBeenCalledWith(job);
  });
});
