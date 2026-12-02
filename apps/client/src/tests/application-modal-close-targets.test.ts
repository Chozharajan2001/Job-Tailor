import { describe, it, expect } from "vitest";
import { resolveApplicationModalCloseTargets } from "../pages/jobs/application-modal-close-targets";

describe("resolveApplicationModalCloseTargets extraction", () => {
  it("closes the application modal verbatim", () => {
    expect(resolveApplicationModalCloseTargets()).toEqual({
      showApplicationModal: false,
    });
  });

  it("returns a fresh object per call", () => {
    expect(resolveApplicationModalCloseTargets()).not.toBe(
      resolveApplicationModalCloseTargets(),
    );
  });
});
