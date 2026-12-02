import { describe, it, expect } from "vitest";
import { buildQuickATSRequest } from "../pages/jobs/quick-ats-request";

describe("buildQuickATSRequest extraction", () => {
  it("builds the quick-ATS endpoint and body", () => {
    expect(buildQuickATSRequest("job-1")).toEqual({
      url: "/resumes/quick-ats-check",
      body: { jobId: "job-1" },
    });
  });

  it("passes ids through verbatim", () => {
    expect(buildQuickATSRequest("abc-xyz").body).toEqual({
      jobId: "abc-xyz",
    });
  });
});
