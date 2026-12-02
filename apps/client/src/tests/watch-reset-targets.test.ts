import { describe, it, expect } from "vitest";
import { resolveWatchResetTargets } from "../pages/jobs/watch-reset-targets";

describe("resolveWatchResetTargets extraction", () => {
  it("clears the watch input verbatim", () => {
    expect(resolveWatchResetTargets()).toEqual({ newWatchValue: "" });
  });

  it("returns a fresh object per call", () => {
    expect(resolveWatchResetTargets()).not.toBe(resolveWatchResetTargets());
  });
});
