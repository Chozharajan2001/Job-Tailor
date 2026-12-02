import { describe, it, expect } from "vitest";
import { resolveTrackerClearTargets } from "../pages/jobs/tracker-clear-targets";

describe("resolveTrackerClearTargets extraction", () => {
  it("resets search and both filters to their defaults", () => {
    expect(resolveTrackerClearTargets()).toEqual({
      searchQuery: "",
      statusFilter: "all",
      workTypeFilter: "all",
    });
  });

  it("returns a fresh object on each call", () => {
    const a = resolveTrackerClearTargets();
    const b = resolveTrackerClearTargets();
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });
});
