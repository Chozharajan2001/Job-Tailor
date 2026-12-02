import { describe, it, expect } from "vitest";
import { resolveSavedSearchTargets } from "../pages/jobs/saved-search-targets";

describe("resolveSavedSearchTargets extraction", () => {
  it("maps a full saved search onto form and submitted state", () => {
    expect(
      resolveSavedSearchTargets({
        query: "backend",
        filters: { location: "Remote", workType: "remote" },
      }),
    ).toEqual({
      globalSearchInput: "backend",
      globalLocationInput: "Remote",
      globalWorkType: "remote",
      submittedQuery: "backend",
      submittedLocation: "Remote",
      globalPage: 1,
    });
  });

  it("defaults missing query, location and work type", () => {
    expect(resolveSavedSearchTargets({})).toEqual({
      globalSearchInput: "",
      globalLocationInput: "",
      globalWorkType: "all",
      submittedQuery: "",
      submittedLocation: "",
      globalPage: 1,
    });
  });

  it("handles missing filters object", () => {
    expect(resolveSavedSearchTargets({ query: "frontend" })).toEqual({
      globalSearchInput: "frontend",
      globalLocationInput: "",
      globalWorkType: "all",
      submittedQuery: "frontend",
      submittedLocation: "",
      globalPage: 1,
    });
  });
});
