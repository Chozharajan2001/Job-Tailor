import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { TrackerWorkspace } from "../components/jobs/TrackerWorkspace";

const jobs = [
  {
    _id: "j1",
    jobTitle: "Backend Engineer",
    companyName: "Acme",
    location: "Remote",
    workType: "remote",
    status: "saved",
    parsedJD: null,
  },
];

function baseProps(over: Record<string, unknown> = {}) {
  return {
    searchQuery: "",
    onSearchChange: () => {},
    onClearSearch: () => {},
    statusFilter: "all",
    onStatusChange: () => {},
    workTypeFilter: "all",
    onWorkTypeChange: () => {},
    sortBy: "newest",
    onSortChange: () => {},
    isLoading: false,
    jobs,
    sortedJobs: jobs,
    selectedJobId: null as string | null,
    onSelectJob: () => {},
    onAddFirst: () => {},
    onClearFilters: () => {},
    selectedJob: null,
    parsing: false,
    attaching: false,
    resumes: [],
    onParse: () => {},
    onCreateApplication: () => {},
    onQuickATSCheck: () => {},
    onAttachResume: () => {},
    ...over,
  };
}

function renderWorkspace(props: Record<string, unknown> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <TrackerWorkspace {...baseProps(props)} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("TrackerWorkspace extraction", () => {
  it("renders filters, job list and the empty detail state", () => {
    renderWorkspace();
    expect(screen.getByLabelText(/search jobs/i)).toBeInTheDocument();
    expect(screen.getByText("Backend Engineer")).toBeInTheDocument();
    expect(
      screen.getByText(/select a job to view details/i),
    ).toBeInTheDocument();
  });

  it("selects a job and shows its detail", () => {
    const onSelect = vi.fn();
    const onParse = vi.fn();
    const { rerender } = renderWorkspace({ onSelectJob: onSelect });
    fireEvent.click(screen.getByText("Backend Engineer"));
    expect(onSelect).toHaveBeenCalledWith("j1");
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    rerender(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <TrackerWorkspace
            {...baseProps({
              selectedJobId: "j1",
              selectedJob: jobs[0],
              onParse,
            })}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    // Unparsed job: the detail pane offers JD parsing.
    fireEvent.click(screen.getByRole("button", { name: /parse jd with ai/i }));
    expect(onParse).toHaveBeenCalledTimes(1);
  });
});
