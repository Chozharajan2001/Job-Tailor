import { describe, it, expect } from "vitest";
import { resolveQuickATSModalOpenTargets } from "../pages/jobs/quick-ats-modal-open-targets";

describe("resolveQuickATSModalOpenTargets extraction", () => {
  it("returns null when there is no selected job", () => {
    expect(resolveQuickATSModalOpenTargets(null)).toBeNull();
    expect(resolveQuickATSModalOpenTargets(undefined)).toBeNull();
  });

  it("opens the modal and carries the job id verbatim", () => {
    expect(resolveQuickATSModalOpenTargets({ _id: "job-7" })).toEqual({
      showQuickATSModal: true,
      jobId: "job-7",
    });
  });
});
