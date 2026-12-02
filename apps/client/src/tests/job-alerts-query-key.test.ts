import { describe, it, expect } from "vitest";
import { JOB_ALERTS_QUERY_KEY } from "../pages/jobs/job-alerts-query-key";

describe("job-alerts-query-key extraction", () => {
  it("points at the shared job-alerts query key", () => {
    expect(JOB_ALERTS_QUERY_KEY).toEqual(["job-alerts"]);
  });

  it("is a stable module constant the job-alerts query can share", () => {
    expect(Array.isArray(JOB_ALERTS_QUERY_KEY)).toBe(true);
    expect(JOB_ALERTS_QUERY_KEY[0]).toBe("job-alerts");
  });
});
