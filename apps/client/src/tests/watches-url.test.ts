import { describe, it, expect } from "vitest";
import { WATCHES_URL } from "../pages/jobs/watches-url";

describe("watches-url extraction", () => {
  it("points at the shared watches endpoint", () => {
    expect(WATCHES_URL).toBe("/search/watches");
  });

  it("is a stable module constant both watches call sites can share", () => {
    expect(typeof WATCHES_URL).toBe("string");
    expect(WATCHES_URL.startsWith("/search/")).toBe(true);
  });
});
