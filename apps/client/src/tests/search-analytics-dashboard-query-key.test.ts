import { describe, it, expect } from "vitest";
import { SEARCH_ANALYTICS_DASHBOARD_QUERY_KEY } from "../pages/jobs/search-analytics-dashboard-query-key";

describe("search-analytics-dashboard-query-key extraction", () => {
  it("points at the shared search-analytics-dashboard query key", () => {
    expect(SEARCH_ANALYTICS_DASHBOARD_QUERY_KEY).toEqual([
      "search-analytics-dashboard",
    ]);
  });

  it("is a stable module constant the analytics query can share", () => {
    expect(Array.isArray(SEARCH_ANALYTICS_DASHBOARD_QUERY_KEY)).toBe(true);
    expect(SEARCH_ANALYTICS_DASHBOARD_QUERY_KEY[0]).toBe(
      "search-analytics-dashboard",
    );
  });
});
