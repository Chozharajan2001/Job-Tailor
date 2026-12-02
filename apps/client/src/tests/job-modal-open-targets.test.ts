import { describe, it, expect } from "vitest";
import { resolveJobModalOpenTargets } from "../pages/jobs/job-modal-open-targets";

describe("resolveJobModalOpenTargets extraction", () => {
  it("opens the job modal verbatim", () => {
    expect(resolveJobModalOpenTargets()).toEqual({ showModal: true });
  });

  it("returns a fresh object per call", () => {
    expect(resolveJobModalOpenTargets()).not.toBe(resolveJobModalOpenTargets());
  });
});
