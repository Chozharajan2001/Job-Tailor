import { describe, it, expect } from "vitest";
import { resolveSaveSearchResetTargets } from "../pages/jobs/save-search-reset-targets";

describe("resolveSaveSearchResetTargets extraction", () => {
  it("closes the modal and clears the name verbatim", () => {
    expect(resolveSaveSearchResetTargets()).toEqual({
      showSaveSearchModal: false,
      saveSearchName: "",
    });
  });

  it("returns a fresh object per call", () => {
    expect(resolveSaveSearchResetTargets()).not.toBe(
      resolveSaveSearchResetTargets(),
    );
  });
});
