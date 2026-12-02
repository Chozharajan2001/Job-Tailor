/**
 * JobsPage feed invalidation-key extraction. Single shared constant for
 * the ["feed"] invalidation prefix in stillHiringMutation onSuccess,
 * verbatim from the page (preserves existing behavior). Same dedup
 * shape as APPLICATIONS_INVALIDATION_KEY / JOBS_QUERY_KEY /
 * GLOBAL_SEARCH_INVALIDATION_KEY — only the shared key moves here.
 * No fetching, no state.
 */
export const FEED_INVALIDATION_KEY = ["feed"] as const;
