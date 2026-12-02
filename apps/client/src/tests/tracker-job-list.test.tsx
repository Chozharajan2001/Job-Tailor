import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TrackerJobList } from "../components/jobs/TrackerJobList";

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
  {
    _id: "j2",
    jobTitle: "Frontend Engineer",
    companyName: "Beta",
    location: "NYC",
    workType: "onsite",
    status: "applied",
    parsedJD: { summary: "x" },
  },
];

describe("TrackerJobList extraction", () => {
  const base = {
    isLoading: false,
    jobs: jobs,
    sortedJobs: jobs,
    selectedJobId: null as string | null,
    onSelect: () => {},
    onAddFirst: () => {},
    onClearFilters: () => {},
  };

  it("renders job cards with status and parse state", () => {
    render(<TrackerJobList {...base} selectedJobId="j1" />);
    expect(screen.getByText("Backend Engineer")).toBeInTheDocument();
    expect(screen.getByText("Frontend Engineer")).toBeInTheDocument();
    expect(screen.getByText("Not parsed")).toBeInTheDocument();
    const selected = screen.getByText("Backend Engineer").closest("button")!;
    expect(selected).toHaveAttribute("aria-pressed", "true");
  });

  it("selects a job on click", () => {
    const onSelect = vi.fn();
    render(<TrackerJobList {...base} onSelect={onSelect} />);
    fireEvent.click(screen.getByText("Backend Engineer"));
    expect(onSelect).toHaveBeenCalledWith("j1");
  });

  it("shows loading, empty and no-match states", () => {
    const { rerender } = render(<TrackerJobList {...base} isLoading={true} />);
    expect(screen.getByLabelText(/loading jobs/i)).toBeInTheDocument();
    rerender(<TrackerJobList {...base} jobs={[]} sortedJobs={[]} />);
    const add = screen.getByRole("button", { name: /add your first job/i });
    expect(add).toBeInTheDocument();
    const onAdd = vi.fn();
    rerender(
      <TrackerJobList {...base} jobs={[]} sortedJobs={[]} onAddFirst={onAdd} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /add your first job/i }),
    );
    expect(onAdd).toHaveBeenCalledTimes(1);
    const onClear = vi.fn();
    rerender(
      <TrackerJobList {...base} sortedJobs={[]} onClearFilters={onClear} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /clear filters/i }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
