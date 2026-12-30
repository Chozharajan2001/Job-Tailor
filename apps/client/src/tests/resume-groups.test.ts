import { describe, expect, it } from "vitest";
import { groupResumesForJob } from "../utils/resumeGroups";

const resumes = [
  { _id: "other1", versionLabel: "Other_v1", jobId: "job-2" },
  { _id: "profile1", versionLabel: "Master", isProfileResume: true },
  { _id: "this1", versionLabel: "This_v2", jobId: "job-1" },
  { _id: "this2", versionLabel: "This_v1", jobId: { _id: "job-1" } },
  { _id: "other2", versionLabel: "Other_v2", jobId: "job-3" },
];

describe("resume grouping (#7)", () => {
  it("groups this-job, profile, then other resumes with labels", () => {
    const groups = groupResumesForJob(resumes, "job-1");
    expect(groups.map((g) => g.key)).toEqual([
      "thisJob",
      "profile",
      "otherJobs",
    ]);
    expect(groups.map((g) => g.label)).toEqual([
      "Tailored for this job",
      "Profile (master) resume",
      "Other job resumes",
    ]);
    expect(groups[0]?.resumes.map((r) => r._id)).toEqual(["this1", "this2"]);
    expect(groups[1]?.resumes.map((r) => r._id)).toEqual(["profile1"]);
    expect(groups[2]?.resumes.map((r) => r._id)).toEqual(["other1", "other2"]);
  });

  it("puts job resumes in the other group when no job is selected", () => {
    const groups = groupResumesForJob(resumes, "");
    expect(groups.map((g) => g.key)).toEqual(["profile", "otherJobs"]);
    expect(groups[1]?.resumes).toHaveLength(4);
  });

  it("omits empty groups and handles an empty list", () => {
    expect(groupResumesForJob([], "job-1")).toEqual([]);
    const onlyProfile = groupResumesForJob(
      [{ _id: "p1", versionLabel: "Master", isProfileResume: true }],
      "job-1",
    );
    expect(onlyProfile.map((g) => g.key)).toEqual(["profile"]);
  });
});
