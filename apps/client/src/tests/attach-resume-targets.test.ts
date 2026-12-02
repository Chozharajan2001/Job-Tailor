import { describe, it, expect } from "vitest";
import { resolveAttachResumeTargets } from "../pages/jobs/attach-resume-targets";

describe("resolveAttachResumeTargets extraction", () => {
  it("returns null when there is no selected job", () => {
    expect(resolveAttachResumeTargets(null, "r1")).toBeNull();
    expect(resolveAttachResumeTargets(undefined, "r1")).toBeNull();
  });

  it("carries the job and resume ids verbatim", () => {
    expect(resolveAttachResumeTargets({ _id: "job-1" }, "resume-9")).toEqual({
      jobId: "job-1",
      resumeId: "resume-9",
    });
  });
});
