import { describe, it, expect } from "vitest";
import { buildAttachResumeRequest } from "../pages/jobs/attach-resume-request";

describe("buildAttachResumeRequest extraction", () => {
  it("builds the attach endpoint and body", () => {
    expect(
      buildAttachResumeRequest({ jobId: "job-1", resumeId: "resume-9" }),
    ).toEqual({
      url: "/jobs/job-1/attach-resume",
      body: { resumeId: "resume-9" },
    });
  });

  it("interpolates any ids verbatim", () => {
    expect(buildAttachResumeRequest({ jobId: "j x", resumeId: "r y" })).toEqual(
      {
        url: "/jobs/j x/attach-resume",
        body: { resumeId: "r y" },
      },
    );
  });
});
