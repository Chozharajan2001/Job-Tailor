export interface GroupableResume {
  _id: string;
  versionLabel: string;
  atsScore?: { overallScore: number };
  isProfileResume?: boolean;
  jobId?: string | { _id: string };
}

export type ResumeGroupKey = "thisJob" | "profile" | "otherJobs";

export interface ResumeGroup<T extends GroupableResume> {
  key: ResumeGroupKey;
  label: string;
  resumes: T[];
}

function jobIdString(jobId: GroupableResume["jobId"]): string {
  if (!jobId) return "";
  return typeof jobId === "string" ? jobId : jobId._id || "";
}

/**
 * Group resumes for the create-application picker (#7): tailored-for-this-job
 * first, then the master/profile resume, then other job resumes. Empty
 * groups are omitted; input order is preserved within each group.
 */
export function groupResumesForJob<T extends GroupableResume>(
  resumes: readonly T[],
  selectedJobId: string,
): ResumeGroup<T>[] {
  const thisJob: T[] = [];
  const profile: T[] = [];
  const otherJobs: T[] = [];
  for (const resume of resumes) {
    if (resume.isProfileResume) {
      profile.push(resume);
    } else if (selectedJobId && jobIdString(resume.jobId) === selectedJobId) {
      thisJob.push(resume);
    } else {
      otherJobs.push(resume);
    }
  }
  const groups: ResumeGroup<T>[] = [];
  if (thisJob.length > 0)
    groups.push({
      key: "thisJob",
      label: "Tailored for this job",
      resumes: thisJob,
    });
  if (profile.length > 0)
    groups.push({
      key: "profile",
      label: "Profile (master) resume",
      resumes: profile,
    });
  if (otherJobs.length > 0)
    groups.push({
      key: "otherJobs",
      label: "Other job resumes",
      resumes: otherJobs,
    });
  return groups;
}
