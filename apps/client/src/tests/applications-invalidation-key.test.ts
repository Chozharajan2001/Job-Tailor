import { describe, it, expect } from "vitest";
import { APPLICATIONS_INVALIDATION_KEY } from "../pages/jobs/applications-invalidation-key";

describe("applications-invalidation-key extraction", () => {
  it("points at the shared applications invalidation prefix", () => {
    expect(APPLICATIONS_INVALIDATION_KEY).toEqual(["applications"]);
  });

  it("is a stable module constant the create-application invalidation can share", () => {
    expect(Array.isArray(APPLICATIONS_INVALIDATION_KEY)).toBe(true);
    expect(APPLICATIONS_INVALIDATION_KEY[0]).toBe("applications");
  });
});
