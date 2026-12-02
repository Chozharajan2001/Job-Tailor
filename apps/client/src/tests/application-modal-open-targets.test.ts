import { describe, it, expect } from "vitest";
import { resolveApplicationModalOpenTargets } from "../pages/jobs/application-modal-open-targets";

describe("resolveApplicationModalOpenTargets extraction", () => {
  it("returns null when there is no selected job", () => {
    expect(resolveApplicationModalOpenTargets(null)).toBeNull();
    expect(resolveApplicationModalOpenTargets(undefined)).toBeNull();
  });

  it("selects the job id and opens the modal verbatim", () => {
    expect(resolveApplicationModalOpenTargets({ _id: "job-1" })).toEqual({
      selectedJobId: "job-1",
      showApplicationModal: true,
    });
  });
});
