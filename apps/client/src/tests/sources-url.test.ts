import { describe, it, expect } from "vitest";
import { SOURCES_URL } from "../pages/jobs/sources-url";

describe("sources-url extraction", () => {
  it("points at the shared search sources endpoint", () => {
    expect(SOURCES_URL).toBe("/search/sources");
  });

  it("is a stable module constant both sources call sites can share", () => {
    expect(typeof SOURCES_URL).toBe("string");
    expect(SOURCES_URL.startsWith("/search/")).toBe(true);
  });
});
