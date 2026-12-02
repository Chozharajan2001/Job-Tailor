import { describe, it, expect } from "vitest";
import { resolveSelectedSearchJobCloseTargets } from "../pages/jobs/selected-search-job-close-targets";

describe("resolveSelectedSearchJobCloseTargets extraction", () => {
  it("clears the selected search job verbatim", () => {
    expect(resolveSelectedSearchJobCloseTargets()).toEqual({
      selectedSearchJob: null,
    });
  });

  it("returns a fresh object per call", () => {
    expect(resolveSelectedSearchJobCloseTargets()).not.toBe(
      resolveSelectedSearchJobCloseTargets(),
    );
  });
});
