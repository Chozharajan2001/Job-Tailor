import { describe, it, expect } from "vitest";
import { resolveIngestResetTargets } from "../pages/jobs/ingest-reset-targets";

describe("resolveIngestResetTargets extraction", () => {
  it("clears the ingest input verbatim", () => {
    expect(resolveIngestResetTargets()).toEqual({ ingestUrlInput: "" });
  });

  it("returns a fresh object per call", () => {
    expect(resolveIngestResetTargets()).not.toBe(resolveIngestResetTargets());
  });
});
