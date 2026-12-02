import { describe, it, expect } from "vitest";
import { resolveResumesList } from "../pages/jobs/resumes-list";
import type { IResume } from "../pages/jobs/jobs-shared";

const resume = {
  _id: "resume-1",
  versionLabel: "v1",
} as IResume;

describe("resolveResumesList extraction", () => {
  it("passes the resumes through verbatim", () => {
    expect(resolveResumesList({ data: { resumes: [resume] } })).toEqual([
      resume,
    ]);
  });

  it("falls back to an empty list when the response is missing", () => {
    expect(resolveResumesList(undefined)).toEqual([]);
    expect(resolveResumesList(null)).toEqual([]);
    expect(resolveResumesList({})).toEqual([]);
    expect(resolveResumesList({ data: undefined })).toEqual([]);
  });
});
