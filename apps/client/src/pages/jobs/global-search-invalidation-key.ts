/**
 * JobsPage global-search invalidation-key extraction. Single shared
 * constant for the three ["global-search"] invalidation prefixes
 * (still-hiring, attach-resume, ingest). The results query itself uses
 * the buildGlobalSearchQueryKey factory; invalidations intentionally
 * use the ["global-search"] prefix so they match all search scopes.
 * Same dedup shape as JOBS_QUERY_KEY — only the shared key moves
 * here. No fetching, no state.
 */
export const GLOBAL_SEARCH_INVALIDATION_KEY = ["global-search"] as const;
