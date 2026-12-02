import type { IResume } from "./jobs-shared";

interface ResumesResponse {
  data?: {
    resumes?: IResume[];
  } | null;
}

/**
 * JobsPage resumes-list extraction. Pure helper: resumes response in,
 * resumes array out. Verbatim logic from the page's `resumes`
 * derivation (`resumesRes?.data?.resumes || []`). Mirrors
 * resolveJobsList — one fallback per list, no shared generic. No
 * state, no effects.
 */
export function resolveResumesList(
  resumesRes: ResumesResponse | null | undefined,
): IResume[] {
  return resumesRes?.data?.resumes || [];
}
