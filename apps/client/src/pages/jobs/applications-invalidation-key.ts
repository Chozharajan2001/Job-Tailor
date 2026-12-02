/**
 * JobsPage applications invalidation-key extraction. Single shared
 * constant for the ["applications"] invalidation prefix in
 * createAppMutation onSuccess. The prefix matches the central
 * queryKeys.applications.all factory (["applications", status]).
 * Same dedup shape as JOBS_QUERY_KEY / GLOBAL_SEARCH_INVALIDATION_KEY
 * — only the shared key moves here. No fetching, no state.
 */
export const APPLICATIONS_INVALIDATION_KEY = ["applications"] as const;
