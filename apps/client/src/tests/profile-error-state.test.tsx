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

import ProfilePage from "../pages/ProfilePage";

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ProfilePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ProfilePage error vs empty (AUD-20)", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockImplementation(() => Promise.reject(new Error("down")));
  });

  it("shows an error panel with retry, not an empty editable profile, on failure", async () => {
    renderPage();
    expect(
      await screen.findByText(/couldn't load your profile/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/master profile/i)).not.toBeInTheDocument();

    const callsBefore = mockGet.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() =>
      expect(mockGet.mock.calls.length).toBeGreaterThan(callsBefore),
    );
  });
});
