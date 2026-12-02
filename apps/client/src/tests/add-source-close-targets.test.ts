import { describe, it, expect } from "vitest";
import { resolveAddSourceCloseTargets } from "../pages/jobs/add-source-close-targets";

describe("resolveAddSourceCloseTargets extraction", () => {
  it("closes the add-source modal verbatim", () => {
    expect(resolveAddSourceCloseTargets()).toEqual({
      showAddSourceModal: false,
    });
  });

  it("returns a fresh object per call", () => {
    expect(resolveAddSourceCloseTargets()).not.toBe(
      resolveAddSourceCloseTargets(),
    );
  });
});
