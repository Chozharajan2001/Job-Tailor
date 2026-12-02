import { describe, it, expect } from "vitest";
import { RESUMES_QUERY_KEY } from "../pages/jobs/resumes-query-key";

describe("resumes-query-key extraction", () => {
  it("points at the shared resumes query key", () => {
    expect(RESUMES_QUERY_KEY).toEqual(["resumes"]);
  });

  it("is a stable module constant both resumes call sites can share", () => {
    expect(Array.isArray(RESUMES_QUERY_KEY)).toBe(true);
    expect(RESUMES_QUERY_KEY[0]).toBe("resumes");
  });
});
