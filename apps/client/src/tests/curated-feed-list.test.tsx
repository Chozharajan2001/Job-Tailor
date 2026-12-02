import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CuratedFeedList } from "../components/jobs/CuratedFeedList";

const jobs = [
  {
    _id: "j1",
    jobTitle: "Data Engineer",
    companyName: "Acme",
    workType: "remote",
    employmentType: "full-time",
    description: "Pipelines.",
    relevanceScore: 65,
    skillsMatchedCount: 2,
    isWatchMatch: true,
    sourceName: "Greenhouse",
    firstSeenAt: "2026-09-01T00:00:00.000Z",
    ghostRisk: 0,
    ghostReasons: [],
    userGhostVerdict: undefined,
  },
];

const base = {
  isFeedPending: false,
  feedJobs: jobs,
  feedPagination: { total: 1, page: 1, pages: 2, limit: 15 },
  feedPage: 1,
  onPageChange: () => {},
  onView: () => {},
  onImport: () => {},
  importing: false,
  onStillHiring: () => {},
};

describe("CuratedFeedList extraction", () => {
  it("renders the feed with named actions and watch badge", () => {
    render(<CuratedFeedList {...base} />);
    expect(screen.getByText("Data Engineer")).toBeInTheDocument();
    expect(screen.getByText(/watched/i)).toBeInTheDocument();
    expect(screen.getByText("Curated 1 matching jobs")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /view data engineer/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /import data engineer/i }),
    ).toBeInTheDocument();
  });

  it("wires view, import, dispute and pagination", () => {
    const onView = vi.fn();
    const onImport = vi.fn();
    const onStill = vi.fn();
    const onPage = vi.fn();
    render(
      <CuratedFeedList
        {...base}
        onView={onView}
        onImport={onImport}
        onStillHiring={onStill}
        onPageChange={onPage}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /view data engineer/i }),
    );
    expect(onView).toHaveBeenCalledWith(jobs[0]);
    fireEvent.click(
      screen.getByRole("button", { name: /import data engineer/i }),
    );
    expect(onImport).toHaveBeenCalledWith(jobs[0]);
    fireEvent.click(screen.getByRole("button", { name: /go to feed page 2/i }));
    expect(onPage).toHaveBeenCalledWith(2);
  });

  it("shows loading and empty states", () => {
    const { rerender } = render(
      <CuratedFeedList {...base} isFeedPending={true} />,
    );
    expect(screen.getByText(/compiling feed/i)).toBeInTheDocument();
    rerender(
      <CuratedFeedList
        {...base}
        feedJobs={[]}
        feedPagination={{ total: 0, page: 1, pages: 1, limit: 15 }}
      />,
    );
    expect(screen.getByText(/your feed is empty/i)).toBeInTheDocument();
  });
});
