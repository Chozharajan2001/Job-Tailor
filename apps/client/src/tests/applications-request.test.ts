import { describe, it, expect } from "vitest";
import { buildApplicationsRequest } from "../pages/jobs/applications-request";

describe("buildApplicationsRequest extraction", () => {
  it("builds the applications endpoint with the payload as body", () => {
    expect(
      buildApplicationsRequest({ jobId: "job-1", status: "applied" }),
    ).toEqual({
      url: "/applications",
      body: { jobId: "job-1", status: "applied" },
    });
  });

  it("passes optional resume data through verbatim", () => {
    expect(buildApplicationsRequest({ jobId: "j9", resumeId: "r2" })).toEqual({
      url: "/applications",
      body: { jobId: "j9", resumeId: "r2" },
    });
  });
});
