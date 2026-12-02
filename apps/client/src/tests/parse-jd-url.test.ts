import { describe, it, expect } from "vitest";
import { buildParseJDUrl } from "../pages/jobs/parse-jd-url";

describe("buildParseJDUrl extraction", () => {
  it("builds the per-job parse endpoint", () => {
    expect(buildParseJDUrl("job-1")).toBe("/jobs/job-1/parse");
  });

  it("interpolates any job id verbatim", () => {
    expect(buildParseJDUrl("abc-xyz")).toBe("/jobs/abc-xyz/parse");
  });
});
