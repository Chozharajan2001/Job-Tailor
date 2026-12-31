import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockGet = vi.hoisted(() => vi.fn());

const seededJob = {
  _id: "j1",
  jobTitle: "Seeded Backend Role",
  companyName: "Seed Corp",
  location: "Remote",
  workType: "remote",
  status: "active",
  isActive: true,
  sourceName: "test",
  createdAt: "2026-09-01T10:00:00.000Z",
  lastSeenAt: "2026-09-01T10:00:00.000Z",
};

const searchJob = {
  _id: "s1",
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
};

const genericResponse = {
  data: {
    jobs: [seededJob],
    job: seededJob,
    resumes: [],
    profile: {},
    watches: [],
    savedSearches: [],
    alerts: [],
    sources: [],
    feed: [],
    analytics: {},
    overview: {},
  },
};

const searchResponse = {
  data: {
    jobs: [searchJob],
    pagination: { total: 30, page: 1, pages: 3, limit: 10 },
  },
};

vi.mock("../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/api")>();
  const ok = () => Promise.resolve(genericResponse);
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

import JobsPage from "../pages/JobsPage";

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <JobsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("JobsPage global filters reset pagination (AUD-48)", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockImplementation((url: unknown) =>
      Promise.resolve(
        typeof url === "string" && url.startsWith("/search")
          ? searchResponse
          : genericResponse,
      ),
    );
  });

  it("changing a global filter returns to page 1", async () => {
    renderPage();
    expect(await screen.findByText("Seeded Backend Role")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Global Job Search/i }));
    fireEvent.change(
      screen.getByLabelText(/search by keywords, title, skills/i),
      { target: { value: "backend" } },
    );
    fireEvent.click(screen.getByRole("button", { name: /^search$/i }));

    // Results paginate; move off page 1 first.
    const page3 = await screen.findByRole("button", { name: /go to page 3/i });
    fireEvent.click(page3);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /go to page 3/i })).toHaveClass(
        "bg-primary",
      ),
    );

    // Narrowing by a filter must reset back to page 1, not strand the
    // user on page 3 of the narrower result set.
    fireEvent.change(screen.getByLabelText(/work type/i), {
      target: { value: "remote" },
    });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /go to page 1/i })).toHaveClass(
        "bg-primary",
      ),
    );
    const searchUrls = mockGet.mock.calls
      .map((call) => call[0])
      .filter(
        (url): url is string =>
          typeof url === "string" && url.startsWith("/search"),
      );
    expect(searchUrls[searchUrls.length - 1]).toContain("workType=remote");
    expect(searchUrls[searchUrls.length - 1]).toContain("page=1");
  });
});
