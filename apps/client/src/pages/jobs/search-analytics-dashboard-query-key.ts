/**
 * JobsPage search-analytics-dashboard query-key extraction. Single shared
 * constant for the ["search-analytics-dashboard"] useQuery key. Same
 * dedup shape as JOB_ALERTS_QUERY_KEY / SAVED_SEARCHES_QUERY_KEY /
 * WATCHES_QUERY_KEY — only the shared key moves here. No fetching,
 * no state.
 */
export const SEARCH_ANALYTICS_DASHBOARD_QUERY_KEY = [
  "search-analytics-dashboard",
] as const;
