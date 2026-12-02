/**
 * JobsPage saved-searches query-key extraction. Single shared constant
 * for the ["saved-searches"] useQuery key. Same dedup shape as
 * WATCHES_QUERY_KEY / RESUMES_QUERY_KEY / SEARCH_SOURCES_QUERY_KEY —
 * only the shared key moves here. No fetching, no state.
 */
export const SAVED_SEARCHES_QUERY_KEY = ["saved-searches"] as const;
