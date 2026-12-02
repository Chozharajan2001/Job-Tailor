import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TrackerDetailPane } from "../components/jobs/TrackerDetailPane";

const job = {
  _id: "j1",
  jobTitle: "Backend Engineer",
  companyName: "Acme",
  location: "Remote",
  workType: "remote",
  parsedJD: {
    summary: "Build APIs.",
    seniorityLevel: "mid",
    focusWeights: { frontend: 0, backend: 100, devops: 0, ai: 0, mobile: 0 },
    requiredSkills: [],
    preferredSkills: [],
    responsibilities: [],
    qualifications: [],
    niceToHaves: [],
    tone: "technical",
  },
};

function renderPane(over: Record<string, unknown> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <TrackerDetailPane
          selectedJob={null}
          parsing={false}
          attaching={false}
          resumes={[]}
          onParse={() => {}}
          onCreateApplication={() => {}}
          onQuickATSCheck={() => {}}
          onAttachResume={() => {}}
          {...over}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("TrackerDetailPane extraction", () => {
  it("shows the empty state with no selection", () => {
    renderPane();
    expect(
      screen.getByText(/select a job to view details/i),
    ).toBeInTheDocument();
  });

  it("renders the detail panel and wires quick actions", () => {
    const onQuick = vi.fn();
    const onCreate = vi.fn();
    renderPane({
      selectedJob: job,
      onQuickATSCheck: onQuick,
      onCreateApplication: onCreate,
    });
    expect(screen.getByText("Backend Engineer")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /check ats score/i }));
    expect(onQuick).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByRole("button", { name: /create application/i }),
    );
    expect(onCreate).toHaveBeenCalledTimes(1);
  });
});
