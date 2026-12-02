import type { GlobalSearchUrlParams } from "./global-search-url";

/**
 * JobsPage global-search query-key extraction. Pure helper: submitted
 * query + filter state in, react-query key out. Verbatim element order
 * from the page's global-search useQuery (scope tag first, then the
 * eight inputs the URL builder also consumes). Reuses the URL params
 * type so key and URL cannot drift apart. No fetching, no state.
 */
export function buildGlobalSearchQueryKey({
  submittedQuery,
  submittedLocation,
  globalWorkType,
  globalEmploymentType,
  globalSalaryMin,
  globalSortBy,
  globalHideGhosts,
  globalPage,
}: GlobalSearchUrlParams): Array<string | number | boolean> {
  return [
    "global-search",
    submittedQuery,
    submittedLocation,
    globalWorkType,
    globalEmploymentType,
    globalSalaryMin,
    globalSortBy,
    globalHideGhosts,
    globalPage,
  ];
}
