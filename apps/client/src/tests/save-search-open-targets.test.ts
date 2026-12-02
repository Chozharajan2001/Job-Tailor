import { describe, it, expect } from "vitest";
import { resolveSaveSearchOpenTargets } from "../pages/jobs/save-search-open-targets";

describe("resolveSaveSearchOpenTargets extraction", () => {
  it("opens the save-search modal verbatim", () => {
    expect(resolveSaveSearchOpenTargets()).toEqual({
      showSaveSearchModal: true,
    });
  });

  it("returns a fresh object per call", () => {
    expect(resolveSaveSearchOpenTargets()).not.toBe(
      resolveSaveSearchOpenTargets(),
    );
  });
});
