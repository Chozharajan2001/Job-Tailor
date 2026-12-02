import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  InsightsPanel,
  generateInsights,
} from "../components/analytics/InsightsPanel";

describe("InsightsPanel extraction", () => {
  it("shows the Start Tracking empty state with no data", () => {
    render(<InsightsPanel data={undefined} />);
    expect(screen.getByText("Start Tracking")).toBeInTheDocument();
  });

  it("celebrates a strong interview rate", () => {
    render(
      <InsightsPanel
        data={{
          totalApplications: 10,
          thisWeekApplied: 5,
          interviewRate: 0.4,
          offerRate: 0.1,
          averageATSScore: 85,
          topMatchingSkills: [],
          commonGaps: [],
          pipelineFunnel: {},
        }}
      />,
    );
    expect(screen.getByText("Strong Interview Rate!")).toBeInTheDocument();
  });

  it("generateInsights caps recommendations at four", () => {
    const insights = generateInsights({
      totalApplications: 20,
      thisWeekApplied: 0,
      interviewRate: 0.1,
      offerRate: 0,
      averageATSScore: 60,
      topMatchingSkills: [],
      commonGaps: [{ skill: "Go", count: 4 }],
      pipelineFunnel: {},
    });
    expect(insights.length).toBeLessThanOrEqual(4);
    expect(insights.map((i) => i.title)).toContain("Close Your Skill Gaps");
  });
});
