import { describe, it, expect } from "vitest";
import { resolveUploadModalCloseTargets } from "../pages/jobs/upload-modal-close-targets";

describe("resolveUploadModalCloseTargets extraction", () => {
  it("closes the upload modal verbatim", () => {
    expect(resolveUploadModalCloseTargets()).toEqual({
      showUploadModal: false,
    });
  });

  it("returns a fresh object per call", () => {
    expect(resolveUploadModalCloseTargets()).not.toBe(
      resolveUploadModalCloseTargets(),
    );
  });
});
