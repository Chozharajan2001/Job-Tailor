import { sanitizeUrl } from "../../lib/sanitizeUrl";

export interface SearchJobLike {
  companyName: string;
  jobTitle: string;
  location: string;
  workType: string;
  employmentType?: string;
  description?: string;
  applyUrl?: string;
  sourceUrl?: string;
}

export interface ImportJobPayload {
  companyName: string;
  jobTitle: string;
  location: string;
  workType: string;
  employmentType: string;
  jdRawText: string | undefined;
  jobLink?: string;
}

/**
 * JobsPage import-payload extraction. Pure helper: search job in,
 * create-job payload out. Verbatim mapping from importToTrackerMutation
 * (employmentType defaults to full-time, description becomes jdRawText,
 * applyUrl/sourceUrl sanitized to jobLink). No fetching, no mutations.
 */
export function buildImportJobPayload(job: SearchJobLike): ImportJobPayload {
  return {
    companyName: job.companyName,
    jobTitle: job.jobTitle,
    location: job.location,
    workType: job.workType,
    employmentType: job.employmentType || "full-time",
    jdRawText: job.description,
    jobLink: sanitizeUrl(job.applyUrl || job.sourceUrl, "") || undefined,
  };
}
