import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { KpiCards } from "../components/analytics/KpiCards";

const data = {
  totalApplications: 20,
  interviewRate: 0.15,
  offerRate: 0.05,
  averageATSScore: 72,
  thisWeekApplied: 3,
};

describe("Analytics KPI context (AWKWARD #6)", () => {
  it("gives every KPI a benchmark tooltip, not just a number", () => {
    render(<KpiCards d={data} />);
    const cards = screen.getAllByTitle(/.+/);
    expect(cards).toHaveLength(5);
    for (const label of [
      "Total Applications",
      "Interview/Offer Rate",
      "Offer Rate",
      "Avg ATS Score",
      "This Week",
    ]) {
      expect(
        cards.some((el) => el.getAttribute("title")?.startsWith(label)),
      ).toBe(true);
    }
    // Benchmarks are real guidance, not placeholders.
    expect(screen.getByTitle(/10-20% interview rate/i)).toBeInTheDocument();
    expect(screen.getByTitle(/aim 75\+/i)).toBeInTheDocument();
  });
});
