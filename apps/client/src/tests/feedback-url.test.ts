import { describe, it, expect } from "vitest";
import { FEEDBACK_URL } from "../pages/jobs/feedback-url";

describe("feedback-url extraction", () => {
  it("points at the shared search feedback endpoint", () => {
    expect(FEEDBACK_URL).toBe("/search/feedback");
  });

  it("is a stable module constant both feedback call sites can share", () => {
    expect(typeof FEEDBACK_URL).toBe("string");
    expect(FEEDBACK_URL.startsWith("/search/")).toBe(true);
  });
});
