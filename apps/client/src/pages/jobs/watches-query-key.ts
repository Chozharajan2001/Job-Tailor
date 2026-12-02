/**
 * JobsPage watches query-key extraction. Single shared constant for
 * the ["watches"] useQuery key. Same dedup shape as RESUMES_QUERY_KEY
 * and SEARCH_SOURCES_QUERY_KEY — only the shared key moves here.
 * No fetching, no state.
 */
export const WATCHES_QUERY_KEY = ["watches"] as const;
