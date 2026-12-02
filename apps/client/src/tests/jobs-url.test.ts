import { describe, it, expect } from "vitest";
import { JOBS_URL } from "../pages/jobs/jobs-url";

describe("jobs-url extraction", () => {
  it("points at the shared jobs endpoint", () => {
    expect(JOBS_URL).toBe("/jobs");
  });

  it("is a stable module constant the three jobs call sites can share", () => {
    expect(typeof JOBS_URL).toBe("string");
    expect(JOBS_URL.startsWith("/")).toBe(true);
  });
});
