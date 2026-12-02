/**
 * JobsPage resumes query-key extraction. Single shared constant for
 * the two ["resumes"] call sites (dropdown useQuery + create-job
 * invalidation). Same dedup shape as RESUMES_URL / JOBS_URL /
 * SAVED_SEARCHES_URL — only the shared key moves here. No fetching,
 * no state.
 */
export const RESUMES_QUERY_KEY = ["resumes"] as const;
