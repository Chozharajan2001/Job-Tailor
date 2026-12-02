import { describe, it, expect } from "vitest";
import { resolveJobModalCloseTargets } from "../pages/jobs/job-modal-close-targets";

describe("resolveJobModalCloseTargets extraction", () => {
  it("closes the job modal verbatim", () => {
    expect(resolveJobModalCloseTargets()).toEqual({ showModal: false });
  });

  it("returns a fresh object per call", () => {
    expect(resolveJobModalCloseTargets()).not.toBe(
      resolveJobModalCloseTargets(),
    );
  });
});
