import { describe, it, expect } from "vitest";
import { resolveJobsList } from "../pages/jobs/jobs-list";
import type { IJob } from "../pages/jobs/jobs-shared";

const job = {
  _id: "job-1",
  companyName: "Acme",
  jobTitle: "Dev",
  location: "Remote",
  workType: "remote",
  employmentType: "full-time",
  jdRawText: "raw",
  parsedJD: null,
  status: "saved",
  savedAt: "2026-01-01",
} as IJob;

describe("resolveJobsList extraction", () => {
  it("passes the tracker jobs through verbatim", () => {
    expect(resolveJobsList({ data: { jobs: [job] } })).toEqual([job]);
  });

  it("falls back to an empty list when the response is missing", () => {
    expect(resolveJobsList(undefined)).toEqual([]);
    expect(resolveJobsList(null)).toEqual([]);
    expect(resolveJobsList({})).toEqual([]);
    expect(resolveJobsList({ data: undefined })).toEqual([]);
  });
});
