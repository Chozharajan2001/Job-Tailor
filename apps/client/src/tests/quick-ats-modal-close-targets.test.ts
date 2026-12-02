import { describe, it, expect } from "vitest";
import { resolveQuickATSModalCloseTargets } from "../pages/jobs/quick-ats-modal-close-targets";

describe("resolveQuickATSModalCloseTargets extraction", () => {
  it("closes the Quick ATS modal verbatim", () => {
    expect(resolveQuickATSModalCloseTargets()).toEqual({
      showQuickATSModal: false,
    });
  });

  it("returns a fresh object per call", () => {
    expect(resolveQuickATSModalCloseTargets()).not.toBe(
      resolveQuickATSModalCloseTargets(),
    );
  });
});
