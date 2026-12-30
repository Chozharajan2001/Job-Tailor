import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  WeeklyTrendPanel,
  ScoreCohortsPanel,
} from "../components/analytics/TrendsPanels";
import { KpiCards } from "../components/analytics/KpiCards";
import type {
  ScoreCohort,
  TimeSeriesPoint,
} from "../hooks/useAnalyticsOverview";

const series: TimeSeriesPoint[] = [
  {
    weekStart: "2026-12-14",
    applications: 0,
    interviews: 0,
    interviewRate: 0,
    avgAtsScore: null,
  },
  {
    weekStart: "2026-12-21",
    applications: 3,
    interviews: 1,
    interviewRate: 0.33,
    avgAtsScore: 72.5,
  },
  {
    weekStart: "2026-12-28",
    applications: 2,
    interviews: 1,
    interviewRate: 0.5,
    avgAtsScore: 80,
  },
];

const cohorts: ScoreCohort[] = [
  {
    band: "0-49",
    label: "0-49",
    count: 3,
    interviews: 1,
    offers: 0,
    interviewRate: 0.33,
    offerRate: 0,
  },
  {
    band: "50-74",
    label: "50-74",
    count: 12,
    interviews: 2,
    offers: 1,
    interviewRate: 0.17,
    offerRate: 0.08,
  },
  {
    band: "75+",
    label: "75+",
    count: 20,
    interviews: 8,
    offers: 2,
    interviewRate: 0.4,
    offerRate: 0.1,
  },
  {
    band: "no-score",
    label: "No score",
    count: 0,
    interviews: 0,
    offers: 0,
    interviewRate: 0,
    offerRate: 0,
  },
];

describe("WeeklyTrendPanel (#10)", () => {
  it("renders series tooltips with week volume, rate and avg ATS", () => {
    render(<WeeklyTrendPanel series={series} />);
    expect(screen.getByText(/trend - last 3 weeks/i)).toBeInTheDocument();
    // every week bar in each of the 3 series groups carries the tooltip
    expect(
      screen.getAllByTitle(
        /Week of 2026-12-21: 3 applications, 1 reached interview \(33%\)/i,
      ).length,
    ).toBe(3);
    expect(screen.getAllByTitle(/avg ATS 72\.5/i).length).toBe(3);
    expect(screen.getByText(/Weeks are UTC Mondays/i)).toBeInTheDocument();
  });

  it("shows the empty state when there are no applications", () => {
    render(
      <WeeklyTrendPanel
        series={series.map((p) => ({ ...p, applications: 0, interviews: 0 }))}
      />,
    );
    expect(screen.getByText(/no applications yet/i)).toBeInTheDocument();
  });
});

describe("ScoreCohortsPanel (#10)", () => {
  it("renders bands with counts and flags small samples", () => {
    render(<ScoreCohortsPanel cohorts={cohorts} />);
    expect(screen.getByText(/75\+/)).toBeInTheDocument();
    expect(screen.getByText(/20 applications/)).toBeInTheDocument();
    expect(
      screen.getByText(/3 applications \(small sample\)/),
    ).toBeInTheDocument();
    expect(
      screen.getByTitle(/75\+: 20 applications, 8 reached interview \(40%\)/i),
    ).toBeInTheDocument();
  });

  it("shows the empty state with no applications", () => {
    render(
      <ScoreCohortsPanel
        cohorts={cohorts.map((c) => ({
          ...c,
          count: 0,
          interviews: 0,
          offers: 0,
        }))}
      />,
    );
    expect(screen.getByText(/no applications yet/i)).toBeInTheDocument();
  });
});

describe("KpiCards benchmark tips (pre-existing AWKWARD #6, verified for #10)", () => {
  it("carries benchmark + action tips on the KPI cards", () => {
    render(
      <KpiCards
        d={{
          totalApplications: 10,
          interviewRate: 0.2,
          offerRate: 0.1,
          averageATSScore: 71,
          thisWeekApplied: 2,
        }}
      />,
    );
    expect(screen.getByLabelText(/10-20% interview rate/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/aim 75\+/i)).toBeInTheDocument();
  });
});
