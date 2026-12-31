import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockGet = vi.hoisted(() => vi.fn());

vi.mock("../services/api", () => ({
  api: { get: mockGet },
}));

import InterviewModePage from "../pages/InterviewModePage";

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/interview/a1"]}>
        <Routes>
          <Route path="/interview/:id" element={<InterviewModePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("InterviewModePage error vs not-found and detached refs (AUD-20/21)", () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it("shows a load error with retry, not 'Application Not Found', on failure", async () => {
    mockGet.mockRejectedValue(new Error("down"));
    renderPage();
    expect(
      await screen.findByText(/couldn't load this application/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/application not found/i),
    ).not.toBeInTheDocument();

    const callsBefore = mockGet.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() =>
      expect(mockGet.mock.calls.length).toBeGreaterThan(callsBefore),
    );
  });

  it("renders a 'No resume attached' state when resume and job are detached", async () => {
    mockGet.mockResolvedValue({
      data: {
        application: {
          _id: "a1",
          status: "interview",
          jobId: null,
          resumeId: null,
        },
      },
    });
    renderPage();
    expect(await screen.findByText(/no resume attached/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/job details unavailable/i).length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByText(/application not found/i),
    ).not.toBeInTheDocument();
  });

  it("still renders the job when only the resume is detached", async () => {
    mockGet.mockResolvedValue({
      data: {
        application: {
          _id: "a1",
          status: "interview",
          jobId: {
            _id: "j1",
            companyName: "Acme Corp",
            jobTitle: "Senior Frontend Engineer",
            jdRawText: "Build things.",
          },
          resumeId: null,
        },
      },
    });
    renderPage();
    expect(await screen.findByText(/no resume attached/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/senior frontend engineer/i).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/build things\./i)).toBeInTheDocument();
  });
});
