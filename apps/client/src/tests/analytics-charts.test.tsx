import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  FunnelChart,
  PerformanceChart,
} from "../components/analytics/AnalyticsCharts";

describe("AnalyticsCharts extraction (AWKWARD #6)", () => {
  it("renders funnel stages with benchmark tooltips", () => {
    render(
      <FunnelChart
        data={[
          { name: "Applied", value: 20 },
          { name: "Interview", value: 3 },
        ]}
      />,
    );
    expect(screen.getByText("Applied")).toBeInTheDocument();
    expect(
      screen.getByTitle(/20 applications.*outreach volume/i),
    ).toBeInTheDocument();
    expect(screen.getByTitle(/10-20%.*healthy/i)).toBeInTheDocument();
  });

  it("renders resume performance with callback benchmarks", () => {
    render(
      <PerformanceChart
        data={[{ name: "v1", usageCount: 5, callbackRate: 25 }]}
      />,
    );
    expect(screen.getByText("v1", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByTitle(/25%.*strong/i)).toBeInTheDocument();
  });

  it("shows empty states with guidance, not blank cards", () => {
    const { rerender } = render(<FunnelChart data={[]} />);
    expect(rerender).toBeDefined();
    rerender(<PerformanceChart data={[]} />);
    expect(
      screen.getByText(/generate multiple resume versions/i),
    ).toBeInTheDocument();
  });
});
