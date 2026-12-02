import { describe, it, expect } from "vitest";
import { filterAndSortJobs, selectJobById } from "../pages/jobs/job-filters";
import type { IJob } from "../pages/jobs/jobs-shared";

function job(over: Partial<IJob> = {}): IJob {
  return {
    _id: "id",
    companyName: "Acme",
    jobTitle: "Backend Engineer",
    location: "Remote",
    workType: "remote",
    employmentType: "full-time",
    jdRawText: "",
    parsedJD: null,
    status: "saved",
    savedAt: "2026-01-02T00:00:00.000Z",
    ...over,
  };
}

describe("filterAndSortJobs extraction", () => {
  it("filters by search text across company, title and location", () => {
    const jobs = [
      job({ _id: "1", companyName: "Acme", jobTitle: "Backend" }),
      job({ _id: "2", companyName: "Globex", jobTitle: "Frontend" }),
    ];
    expect(
      filterAndSortJobs(jobs, {
        searchQuery: "acme",
        statusFilter: "all",
        workTypeFilter: "all",
        sortBy: "newest",
      }).map((j) => j._id),
    ).toEqual(["1"]);
  });

  it("filters by status and work type, sorting newest first", () => {
    const jobs = [
      job({
        _id: "old",
        status: "saved",
        workType: "remote",
        savedAt: "2026-01-01T00:00:00.000Z",
      }),
      job({
        _id: "new",
        status: "saved",
        workType: "remote",
        savedAt: "2026-01-03T00:00:00.000Z",
      }),
      job({
        _id: "onsite",
        status: "applied",
        workType: "onsite",
        savedAt: "2026-01-04T00:00:00.000Z",
      }),
    ];
    expect(
      filterAndSortJobs(jobs, {
        searchQuery: "",
        statusFilter: "saved",
        workTypeFilter: "remote",
        sortBy: "newest",
      }).map((j) => j._id),
    ).toEqual(["new", "old"]);
  });

  it("sorts by company and title", () => {
    const jobs = [
      job({ _id: "b", companyName: "Beta", jobTitle: "Zebra" }),
      job({ _id: "a", companyName: "Alpha", jobTitle: "Apple" }),
    ];
    expect(
      filterAndSortJobs(jobs, {
        searchQuery: "",
        statusFilter: "all",
        workTypeFilter: "all",
        sortBy: "company",
      }).map((j) => j._id),
    ).toEqual(["a", "b"]);
    expect(
      filterAndSortJobs(jobs, {
        searchQuery: "",
        statusFilter: "all",
        workTypeFilter: "all",
        sortBy: "title",
      }).map((j) => j._id),
    ).toEqual(["a", "b"]);
  });
});

describe("selectJobById extraction", () => {
  it("returns the matching job and null when missing", () => {
    const jobs = [job({ _id: "1" }), job({ _id: "2" })];
    expect(selectJobById(jobs, "2")?._id).toBe("2");
    expect(selectJobById(jobs, null)).toBeNull();
    expect(selectJobById(jobs, "nope")).toBeNull();
    expect(selectJobById([], "1")).toBeNull();
  });
});
