import { describe, it, expect } from "vitest";
import { JOBS_QUERY_KEY } from "../pages/jobs/jobs-query-key";

describe("jobs-query-key extraction", () => {
  it("points at the shared jobs invalidation prefix", () => {
    expect(JOBS_QUERY_KEY).toEqual(["jobs"]);
  });

  it("is a stable module constant the four jobs invalidations can share", () => {
    expect(Array.isArray(JOBS_QUERY_KEY)).toBe(true);
    expect(JOBS_QUERY_KEY[0]).toBe("jobs");
  });
});
