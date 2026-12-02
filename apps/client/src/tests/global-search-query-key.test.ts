import { describe, it, expect } from "vitest";
import { buildGlobalSearchQueryKey } from "../pages/jobs/global-search-query-key";

const base = {
  submittedQuery: "backend",
  submittedLocation: "Remote",
  globalWorkType: "remote",
  globalEmploymentType: "full-time",
  globalSalaryMin: "100000",
  globalSortBy: "relevance",
  globalHideGhosts: true,
  globalPage: 2,
};

describe("buildGlobalSearchQueryKey extraction", () => {
  it("builds the nine-element key in query order", () => {
    expect(buildGlobalSearchQueryKey(base)).toEqual([
      "global-search",
      "backend",
      "Remote",
      "remote",
      "full-time",
      "100000",
      "relevance",
      true,
      2,
    ]);
  });

  it("changes identity when paging", () => {
    const a = buildGlobalSearchQueryKey(base);
    const b = buildGlobalSearchQueryKey({ ...base, globalPage: 3 });
    expect(a).not.toEqual(b);
    expect(b[8]).toBe(3);
  });
});
