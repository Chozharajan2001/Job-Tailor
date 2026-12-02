import { describe, it, expect } from "vitest";
import { SAVED_SEARCHES_QUERY_KEY } from "../pages/jobs/saved-searches-query-key";

describe("saved-searches-query-key extraction", () => {
  it("points at the shared saved-searches query key", () => {
    expect(SAVED_SEARCHES_QUERY_KEY).toEqual(["saved-searches"]);
  });

  it("is a stable module constant the saved-searches query can share", () => {
    expect(Array.isArray(SAVED_SEARCHES_QUERY_KEY)).toBe(true);
    expect(SAVED_SEARCHES_QUERY_KEY[0]).toBe("saved-searches");
  });
});
