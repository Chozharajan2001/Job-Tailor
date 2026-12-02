import { describe, it, expect } from "vitest";
import { WATCHES_QUERY_KEY } from "../pages/jobs/watches-query-key";

describe("watches-query-key extraction", () => {
  it("points at the shared watches query key", () => {
    expect(WATCHES_QUERY_KEY).toEqual(["watches"]);
  });

  it("is a stable module constant the watches query can share", () => {
    expect(Array.isArray(WATCHES_QUERY_KEY)).toBe(true);
    expect(WATCHES_QUERY_KEY[0]).toBe("watches");
  });
});
