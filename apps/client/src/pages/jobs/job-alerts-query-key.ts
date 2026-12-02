/**
 * JobsPage job-alerts query-key extraction. Single shared constant for
 * the ["job-alerts"] useQuery key. Same dedup shape as
 * SAVED_SEARCHES_QUERY_KEY / WATCHES_QUERY_KEY / RESUMES_QUERY_KEY —
 * only the shared key moves here. No fetching, no state.
 */
export const JOB_ALERTS_QUERY_KEY = ["job-alerts"] as const;
