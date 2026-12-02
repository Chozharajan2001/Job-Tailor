import { describe, it, expect } from "vitest";
import { resolveAddSourceOpenTargets } from "../pages/jobs/add-source-open-targets";

describe("resolveAddSourceOpenTargets extraction", () => {
  it("opens the add-source modal verbatim", () => {
    expect(resolveAddSourceOpenTargets()).toEqual({
      showAddSourceModal: true,
    });
  });

  it("returns a fresh object per call", () => {
    expect(resolveAddSourceOpenTargets()).not.toBe(
      resolveAddSourceOpenTargets(),
    );
  });
});
