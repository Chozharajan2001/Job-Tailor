import { describe, it, expect } from "vitest";
import { buildApplicationPayload } from "../pages/jobs/application-payload";

describe("buildApplicationPayload extraction", () => {
  it("attaches the selected job id to the form data", () => {
    expect(
      buildApplicationPayload({ resumeId: "r1", status: "applied" }, "job-1"),
    ).toEqual({ resumeId: "r1", status: "applied", jobId: "job-1" });
  });

  it("returns null when no job is selected", () => {
    expect(buildApplicationPayload({ resumeId: "r1" }, null)).toBeNull();
  });

  it("passes through sparse form data", () => {
    expect(buildApplicationPayload({}, "job-9")).toEqual({ jobId: "job-9" });
  });
});
