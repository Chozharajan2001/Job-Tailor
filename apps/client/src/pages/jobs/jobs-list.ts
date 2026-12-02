import type { IJob } from "./jobs-shared";

interface JobsResponse {
  data?: {
    jobs?: IJob[];
  } | null;
}

/**
 * JobsPage jobs-list extraction. Pure helper: tracker list response in,
 * jobs array out. Verbatim logic from the page's `jobs` derivation
 * (`jobsRes?.data?.jobs || []`). No state, no effects — the page
 * derives its tracker list through this helper.
 */
export function resolveJobsList(
  jobsRes: JobsResponse | null | undefined,
): IJob[] {
  return jobsRes?.data?.jobs || [];
}
