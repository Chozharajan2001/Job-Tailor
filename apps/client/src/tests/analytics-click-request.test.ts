import { describe, it, expect } from "vitest";
import { buildAnalyticsClickRequest } from "../pages/jobs/analytics-click-request";

describe("buildAnalyticsClickRequest extraction", () => {
  it("builds the analytics click request for a viewed job", () => {
    expect(buildAnalyticsClickRequest({ _id: "job-1" })).toEqual({
      url: "/search/analytics/click",
      body: { canonicalJobId: "job-1" },
    });
  });

  it("returns null when there is no job to track", () => {
    expect(buildAnalyticsClickRequest(null)).toBeNull();
    expect(buildAnalyticsClickRequest(undefined)).toBeNull();
  });

  it("returns null when the job has no id", () => {
    expect(buildAnalyticsClickRequest({})).toBeNull();
  });
});
