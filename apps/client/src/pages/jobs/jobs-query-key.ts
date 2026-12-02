/**
 * JobsPage jobs query-key extraction. Single shared constant for the
 * four ["jobs"] invalidation prefixes (attach-resume, import, create,
 * parse). The list query itself uses the central queryKeys.jobs.list
 * factory; invalidations intentionally use the ["jobs"] prefix so they
 * match all job scopes. Same dedup shape as RESUMES_QUERY_KEY —
 * only the shared key moves here. No fetching, no state.
 */
export const JOBS_QUERY_KEY = ["jobs"] as const;
