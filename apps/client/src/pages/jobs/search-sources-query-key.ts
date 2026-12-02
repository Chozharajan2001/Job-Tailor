/**
 * JobsPage search-sources query-key extraction. Single shared constant
 * for the two ["search-sources"] call sites (register-source
 * invalidation + sources useQuery). Same dedup shape as
 * RESUMES_QUERY_KEY — only the shared key moves here. No fetching,
 * no state.
 */
export const SEARCH_SOURCES_QUERY_KEY = ["search-sources"] as const;
