import { describe, it, expect } from "vitest";
import { SEARCH_SOURCES_QUERY_KEY } from "../pages/jobs/search-sources-query-key";

describe("search-sources-query-key extraction", () => {
  it("points at the shared search-sources query key", () => {
    expect(SEARCH_SOURCES_QUERY_KEY).toEqual(["search-sources"]);
  });

  it("is a stable module constant both search-sources call sites can share", () => {
    expect(Array.isArray(SEARCH_SOURCES_QUERY_KEY)).toBe(true);
    expect(SEARCH_SOURCES_QUERY_KEY[0]).toBe("search-sources");
  });
});
