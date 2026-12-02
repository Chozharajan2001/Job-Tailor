import { describe, it, expect } from "vitest";
import { buildSavedSearchDeleteUrl } from "../pages/jobs/saved-search-delete-url";

describe("buildSavedSearchDeleteUrl extraction", () => {
  it("builds the per-search delete endpoint", () => {
    expect(buildSavedSearchDeleteUrl("s1")).toBe("/search/saved/s1");
  });

  it("interpolates any saved-search id verbatim", () => {
    expect(buildSavedSearchDeleteUrl("xyz-9")).toBe("/search/saved/xyz-9");
  });
});
