import { describe, it, expect } from "vitest";
import { resolveSaveSearchCloseTargets } from "../pages/jobs/save-search-close-targets";

describe("resolveSaveSearchCloseTargets extraction", () => {
  it("closes the save-search modal verbatim", () => {
    expect(resolveSaveSearchCloseTargets()).toEqual({
      showSaveSearchModal: false,
    });
  });

  it("returns a fresh object per call", () => {
    expect(resolveSaveSearchCloseTargets()).not.toBe(
      resolveSaveSearchCloseTargets(),
    );
  });
});
