import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GlobalSearchWorkspace } from "../components/jobs/GlobalSearchWorkspace";

function baseProps(over: Record<string, unknown> = {}) {
  return {
    alerts: [],
    dismissingAll: false,
    onDismissAll: () => {},
    onViewAlert: () => {},
    onDismissAlert: () => {},
    onImportAlert: () => {},
    ingestUrlInput: "",
    onIngestUrlChange: () => {},
    ingesting: false,
    onIngestSubmit: () => {},
    savedSearches: [],
    onRunSavedSearch: () => {},
    onToggleSavedSearchAlerts: () => {},
    onDeleteSavedSearch: () => {},
    watches: [],
    newWatchValue: "",
    onNewWatchValueChange: () => {},
    newWatchType: "company",
    onNewWatchTypeChange: () => {},
    creatingWatch: false,
    onCreateWatch: () => {},
    onToggleWatch: () => {},
    onDeleteWatch: () => {},
    globalSubTab: "search" as const,
    onSubTabChange: () => {},
    globalSearchInput: "",
    onSearchInputChange: () => {},
    globalLocationInput: "",
    onLocationChange: () => {},
    globalWorkType: "all",
    onWorkTypeChange: () => {},
    globalEmploymentType: "all",
    onEmploymentTypeChange: () => {},
    globalSalaryMin: "",
    onSalaryMinChange: () => {},
    globalSortBy: "relevance",
    onSortByChange: () => {},
    globalHideGhosts: false,
    onHideGhostsChange: () => {},
    showSaveSearch: false,
    onSaveSearch: () => {},
    onSearch: () => {},
    isSearching: false,
    submittedQuery: "",
    submittedLocation: "",
    searchJobsList: [],
    searchPagination: null,
    globalPage: 1,
    onGlobalPageChange: () => {},
    onViewSearchJob: () => {},
    onImportSearchJob: () => {},
    importing: false,
    onStillHiringSearch: () => {},
    isFeedPending: false,
    feedJobs: [],
    feedPagination: null,
    feedPage: 1,
    onFeedPageChange: () => {},
    onViewFeedJob: () => {},
    onImportFeedJob: () => {},
    onStillHiringFeed: () => {},
    analyticsData: null,
    verifying: false,
    onVerifyLinks: () => {},
    onRegisterSource: () => {},
    onTrustOverride: () => {},
    ...over,
  };
}

describe("GlobalSearchWorkspace extraction", () => {
  it("renders header, left panels and search filters", () => {
    render(<GlobalSearchWorkspace {...baseProps()} />);
    expect(screen.getByText("Global Job Search")).toBeInTheDocument();
    expect(screen.getByText(/Index Job via URL/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /search/i })).toBeInTheDocument();
  });

  it("switches to feed and quality panes", () => {
    const onSubTab = vi.fn();
    const { rerender } = render(
      <GlobalSearchWorkspace {...baseProps({ onSubTabChange: onSubTab })} />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /curated feed/i }));
    expect(onSubTab).toHaveBeenCalledWith("feed");

    rerender(
      <GlobalSearchWorkspace {...baseProps({ globalSubTab: "feed" })} />,
    );
    expect(
      screen.getByText(/Personalized Job Discovery Feed/i),
    ).toBeInTheDocument();

    rerender(
      <GlobalSearchWorkspace {...baseProps({ globalSubTab: "quality" })} />,
    );
    expect(
      screen.getByText(/Search Quality & Ingestion Dashboard/i),
    ).toBeInTheDocument();
  });
});
