import { describe, it, expect } from "vitest";
import { GLOBAL_SEARCH_INVALIDATION_KEY } from "../pages/jobs/global-search-invalidation-key";

describe("global-search-invalidation-key extraction", () => {
  it("points at the shared global-search invalidation prefix", () => {
    expect(GLOBAL_SEARCH_INVALIDATION_KEY).toEqual(["global-search"]);
  });

  it("is a stable module constant the three global-search invalidations can share", () => {
    expect(Array.isArray(GLOBAL_SEARCH_INVALIDATION_KEY)).toBe(true);
    expect(GLOBAL_SEARCH_INVALIDATION_KEY[0]).toBe("global-search");
  });
});
