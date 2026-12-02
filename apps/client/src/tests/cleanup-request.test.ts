import { describe, it, expect } from "vitest";
import { buildCleanupRequest } from "../pages/jobs/cleanup-request";

describe("buildCleanupRequest extraction", () => {
  it("builds the cleanup endpoint with an empty body", () => {
    expect(buildCleanupRequest()).toEqual({
      url: "/search/cleanup",
      body: {},
    });
  });

  it("returns a fresh body object on each call", () => {
    const a = buildCleanupRequest();
    const b = buildCleanupRequest();
    expect(a).toEqual(b);
    expect(a.body).not.toBe(b.body);
  });
});
