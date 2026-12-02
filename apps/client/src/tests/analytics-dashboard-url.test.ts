import { describe, it, expect } from "vitest";
import { ANALYTICS_DASHBOARD_URL } from "../pages/jobs/analytics-dashboard-url";

describe("analytics-dashboard-url extraction", () => {
  it("points at the shared analytics dashboard endpoint", () => {
    expect(ANALYTICS_DASHBOARD_URL).toBe("/search/analytics/dashboard");
  });

  it("is a stable module constant the analytics query can share", () => {
    expect(typeof ANALYTICS_DASHBOARD_URL).toBe("string");
    expect(ANALYTICS_DASHBOARD_URL.startsWith("/search/")).toBe(true);
  });
});
