import { describe, it, expect } from "vitest";
import { ALERTS_URL } from "../pages/jobs/alerts-url";

describe("alerts-url extraction", () => {
  it("points at the shared alerts endpoint", () => {
    expect(ALERTS_URL).toBe("/search/alerts");
  });

  it("is a stable module constant the alerts call sites can share", () => {
    expect(typeof ALERTS_URL).toBe("string");
    expect(ALERTS_URL.startsWith("/search/")).toBe(true);
  });
});
