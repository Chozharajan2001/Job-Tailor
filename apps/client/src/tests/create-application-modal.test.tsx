import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockGet = vi.hoisted(() => vi.fn());

vi.mock("../services/api", () => ({
  api: {
    get: mockGet,
    post: vi.fn(async () => ({ data: {} })),
  },
}));

import CreateApplicationModal from "../components/CreateApplicationModal";

function renderModal() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <CreateApplicationModal onClose={() => {}} />
    </QueryClientProvider>,
  );
}

describe("CreateApplicationModal error vs empty (AUD-20)", () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a load error with retry, not 'No jobs found', on fetch failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockGet.mockRejectedValue(new Error("down"));
    renderModal();
    expect(
      await screen.findByText(/couldn't load your jobs and resumes/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/no jobs found/i)).not.toBeInTheDocument();

    const callsBefore = mockGet.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() =>
      expect(mockGet.mock.calls.length).toBeGreaterThan(callsBefore),
    );
  });

  it("shows the empty state only when the fetch succeeds with no jobs", async () => {
    mockGet.mockResolvedValue({ data: { jobs: [], resumes: [] } });
    renderModal();
    expect(await screen.findByText(/no jobs found/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/couldn't load your jobs and resumes/i),
    ).not.toBeInTheDocument();
  });
});
