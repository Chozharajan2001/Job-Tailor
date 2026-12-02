interface SearchJobsResponse<T> {
  data?: {
    jobs?: T[];
  } | null;
}

/**
 * JobsPage search-jobs-list extraction. Pure helper: global search
 * response in, jobs array out. Verbatim logic from the page's
 * `searchJobsList` derivation (`searchRes?.data?.jobs || []`).
 * Generic so the call site keeps its own job shape — mirrors
 * resolveJobsList / resolveResumesList (one fallback per list, no
 * shared generic runtime). No state, no effects.
 */
export function resolveSearchJobsList<T>(
  searchRes: SearchJobsResponse<T> | null | undefined,
): T[] {
  return searchRes?.data?.jobs || [];
}
