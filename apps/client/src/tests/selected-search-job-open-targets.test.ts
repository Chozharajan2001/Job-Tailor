import { describe, it, expect } from "vitest";
import { resolveSelectedSearchJobOpenTargets } from "../pages/jobs/selected-search-job-open-targets";

describe("resolveSelectedSearchJobOpenTargets extraction", () => {
  it("carries the viewed job verbatim", () => {
    const job = { _id: "job-1", jobTitle: "Dev" };
    expect(resolveSelectedSearchJobOpenTargets(job)).toEqual({
      selectedSearchJob: job,
    });
  });

  it("returns a fresh object per call", () => {
    const job = { _id: "job-1" };
    expect(resolveSelectedSearchJobOpenTargets(job)).not.toBe(
      resolveSelectedSearchJobOpenTargets(job),
    );
  });
});
