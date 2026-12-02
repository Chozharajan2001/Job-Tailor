import { describe, it, expect } from "vitest";
import { buildGlobalSearchUrl } from "../pages/jobs/global-search-url";

describe("buildGlobalSearchUrl extraction", () => {
  it("encodes query and location and appends all filters", () => {
    expect(
      buildGlobalSearchUrl({
        submittedQuery: "backend engineer",
        submittedLocation: "San Francisco, CA",
        globalWorkType: "remote",
        globalEmploymentType: "full-time",
        globalSalaryMin: "100000",
        globalSortBy: "relevance",
        globalHideGhosts: true,
        globalPage: 2,
      }),
    ).toBe(
      "/search?q=backend%20engineer&location=San%20Francisco%2C%20CA&workType=remote&employmentType=full-time&salaryMin=100000&sortBy=relevance&hideGhosts=true&page=2&limit=10",
    );
  });

  it("handles empty filters with defaults", () => {
    expect(
      buildGlobalSearchUrl({
        submittedQuery: "",
        submittedLocation: "",
        globalWorkType: "all",
        globalEmploymentType: "all",
        globalSalaryMin: "",
        globalSortBy: "relevance",
        globalHideGhosts: false,
        globalPage: 1,
      }),
    ).toBe(
      "/search?q=&location=&workType=all&employmentType=all&salaryMin=&sortBy=relevance&hideGhosts=false&page=1&limit=10",
    );
  });
});
