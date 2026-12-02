import { describe, it, expect } from "vitest";
import { resolveSearchJobsList } from "../pages/jobs/search-jobs-list";

describe("resolveSearchJobsList extraction", () => {
  it("passes the global search jobs through verbatim", () => {
    const jobs = [{ _id: "job-1" }];
    expect(resolveSearchJobsList({ data: { jobs } })).toEqual(jobs);
  });

  it("falls back to an empty list when the response is missing", () => {
    expect(resolveSearchJobsList(undefined)).toEqual([]);
    expect(resolveSearchJobsList(null)).toEqual([]);
    expect(resolveSearchJobsList({})).toEqual([]);
    expect(resolveSearchJobsList({ data: undefined })).toEqual([]);
  });
});
