import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockGet = vi.hoisted(() =>
  vi.fn(() => Promise.reject(new Error("down"))),
);

vi.mock("../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/api")>();
  const ok = () => Promise.resolve({ data: {} });
  return {
    ...actual,
    api: {
      get: mockGet,
      post: vi.fn(ok),
      put: vi.fn(ok),
      patch: vi.fn(ok),
      delete: vi.fn(ok),
    },
  };
});

import DashboardPage from "../pages/DashboardPage";

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("DashboardPage error vs empty (AUD-20)", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockImplementation(() => Promise.reject(new Error("down")));
  });

  it("shows an error panel with retry, not onboarding, on failure", async () => {
    renderPage();
    expect(
      await screen.findByText(/couldn't load dashboard/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/get started in 3 steps/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/total applications/i)).not.toBeInTheDocument();

    const callsBefore = mockGet.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() =>
      expect(mockGet.mock.calls.length).toBeGreaterThan(callsBefore),
    );
  });
});
