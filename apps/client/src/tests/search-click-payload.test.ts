import { describe, it, expect } from "vitest";
import { buildSearchClickPayload } from "../pages/jobs/search-click-payload";

describe("buildSearchClickPayload extraction", () => {
  it("builds the analytics click payload from the job id", () => {
    expect(buildSearchClickPayload({ _id: "job-1" })).toEqual({
      canonicalJobId: "job-1",
    });
  });

  it("returns null when there is no job to track", () => {
    expect(buildSearchClickPayload(null)).toBeNull();
    expect(buildSearchClickPayload(undefined)).toBeNull();
    expect(buildSearchClickPayload({})).toBeNull();
  });
});
