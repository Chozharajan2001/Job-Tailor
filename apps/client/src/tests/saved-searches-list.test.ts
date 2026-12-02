import { describe, it, expect } from "vitest";
import { resolveSavedSearchesList } from "../pages/jobs/saved-searches-list";

describe("resolveSavedSearchesList extraction", () => {
  it("passes the saved searches through verbatim", () => {
    const savedSearches = [{ _id: "search-1" }];
    expect(resolveSavedSearchesList({ data: { savedSearches } })).toEqual(
      savedSearches,
    );
  });

  it("falls back to an empty list when the response is missing", () => {
    expect(resolveSavedSearchesList(undefined)).toEqual([]);
    expect(resolveSavedSearchesList(null)).toEqual([]);
    expect(resolveSavedSearchesList({})).toEqual([]);
    expect(resolveSavedSearchesList({ data: undefined })).toEqual([]);
  });
});
