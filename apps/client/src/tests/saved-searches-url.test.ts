import { describe, it, expect } from "vitest";
import { SAVED_SEARCHES_URL } from "../pages/jobs/saved-searches-url";

describe("saved-searches-url extraction", () => {
  it("points at the shared saved searches endpoint", () => {
    expect(SAVED_SEARCHES_URL).toBe("/search/saved");
  });

  it("is a stable module constant both saved-search call sites can share", () => {
    expect(typeof SAVED_SEARCHES_URL).toBe("string");
    expect(SAVED_SEARCHES_URL.startsWith("/search/")).toBe(true);
  });
});
