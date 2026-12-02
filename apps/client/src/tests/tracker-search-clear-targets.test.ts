import { describe, it, expect } from "vitest";
import { resolveTrackerSearchClearTargets } from "../pages/jobs/tracker-search-clear-targets";

describe("resolveTrackerSearchClearTargets extraction", () => {
  it("clears only the tracker search query verbatim", () => {
    expect(resolveTrackerSearchClearTargets()).toEqual({
      searchQuery: "",
    });
  });

  it("returns a fresh object per call", () => {
    expect(resolveTrackerSearchClearTargets()).not.toBe(
      resolveTrackerSearchClearTargets(),
    );
  });
});
