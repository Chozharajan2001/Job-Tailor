import { describe, it, expect } from "vitest";
import { RESUMES_URL } from "../pages/jobs/resumes-url";

describe("resumes-url extraction", () => {
  it("points at the shared resumes endpoint", () => {
    expect(RESUMES_URL).toBe("/resumes");
  });

  it("is a stable module constant the resumes call site can share", () => {
    expect(typeof RESUMES_URL).toBe("string");
    expect(RESUMES_URL.startsWith("/")).toBe(true);
  });
});
