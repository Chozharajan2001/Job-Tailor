import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SearchResultsList } from "../components/jobs/SearchResultsList";

const jobs = [
  {
    _id: "j1",
    jobTitle: "Senior Backend Engineer",
    companyName: "Stripe",
    workType: "remote",
    employmentType: "full-time",
    description: "Build payments APIs.",
    relevanceScore: 65,
    skillsMatchedCount: 3,
    sourceName: "Greenhouse",
    firstSeenAt: "2026-09-01T00:00:00.000Z",
    ghostRisk: 0.1,
    ghostReasons: [],
    userGhostVerdict: undefined,
  },
];

const pagination = { total: 1, page: 1, pages: 2, limit: 10 };

describe("SearchResultsList extraction", () => {
  const base = {
    isSearching: false,
    submittedQuery: "backend",
    submittedLocation: "",
    searchJobsList: jobs,
    searchPagination: pagination,
    globalPage: 1,
    onPageChange: () => {},
    onView: () => {},
    onImport: () => {},
    importing: false,
    onStillHiring: () => {},
  };

  it("renders results with named actions", () => {
    render(<SearchResultsList {...base} />);
    expect(screen.getByText("Senior Backend Engineer")).toBeInTheDocument();
    expect(screen.getByText("Found 1 matching jobs")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /view senior backend engineer/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /import senior backend engineer/i }),
    ).toBeInTheDocument();
  });

  it("wires view, import, dispute and pagination", () => {
    const onView = vi.fn();
    const onImport = vi.fn();
    const onStill = vi.fn();
    const onPage = vi.fn();
    render(
      <SearchResultsList
        {...base}
        onView={onView}
        onImport={onImport}
        onStillHiring={onStill}
        onPageChange={onPage}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /view senior backend engineer/i }),
    );
    expect(onView).toHaveBeenCalledWith(jobs[0]);
    fireEvent.click(
      screen.getByRole("button", { name: /import senior backend engineer/i }),
    );
    expect(onImport).toHaveBeenCalledWith(jobs[0]);
    fireEvent.click(screen.getByRole("button", { name: /2/i }));
    expect(onPage).toHaveBeenCalledWith(2);
  });

  it("shows loading, idle and empty states", () => {
    const { rerender } = render(
      <SearchResultsList {...base} isSearching={true} />,
    );
    expect(screen.getByText(/searching canonical/i)).toBeInTheDocument();
    rerender(
      <SearchResultsList
        {...base}
        submittedQuery=""
        submittedLocation=""
        searchJobsList={[]}
      />,
    );
    expect(screen.getByText(/run a search above/i)).toBeInTheDocument();
    rerender(
      <SearchResultsList
        {...base}
        submittedQuery="x"
        searchJobsList={[]}
        searchPagination={{ total: 0, page: 1, pages: 1, limit: 10 }}
      />,
    );
    expect(screen.getByText(/no matching postings/i)).toBeInTheDocument();
  });
});
