import { describe, it, expect } from "vitest";
import { resolveParseJobTargets } from "../pages/jobs/parse-job-targets";

describe("resolveParseJobTargets extraction", () => {
  it("returns null when there is no selected job", () => {
    expect(resolveParseJobTargets(null)).toBeNull();
    expect(resolveParseJobTargets(undefined)).toBeNull();
  });

  it("carries the job id verbatim", () => {
    expect(resolveParseJobTargets({ _id: "job-1" })).toEqual({
      jobId: "job-1",
    });
  });
});
