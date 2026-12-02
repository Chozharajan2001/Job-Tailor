import { describe, it, expect } from "vitest";
import {
  resolveSearchSubmitTargets,
  shouldShowSaveSearch,
} from "../pages/jobs/search-submit-targets";

describe("resolveSearchSubmitTargets extraction", () => {
  it("mirrors inputs onto submitted state and resets page", () => {
    expect(resolveSearchSubmitTargets("backend", "Remote")).toEqual({
      submittedQuery: "backend",
      submittedLocation: "Remote",
      globalPage: 1,
    });
  });

  it("passes through empty inputs unchanged", () => {
    expect(resolveSearchSubmitTargets("", "")).toEqual({
      submittedQuery: "",
      submittedLocation: "",
      globalPage: 1,
    });
  });

  it("shows save-search only when a query or location is submitted", () => {
    expect(shouldShowSaveSearch("", "")).toBe(false);
    expect(shouldShowSaveSearch("backend", "")).toBe(true);
    expect(shouldShowSaveSearch("", "Remote")).toBe(true);
  });
});
