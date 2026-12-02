export interface GlobalSearchUrlParams {
  submittedQuery: string;
  submittedLocation: string;
  globalWorkType: string;
  globalEmploymentType: string;
  globalSalaryMin: string;
  globalSortBy: string;
  globalHideGhosts: boolean;
  globalPage: number;
}

/**
 * JobsPage global-search URL extraction. Pure helper: submitted query
 * + filter state in, /search URL out. Verbatim template from the
 * page's global-search queryFn (query/location encoded, remaining
 * filters interpolated, limit fixed at 10). No fetching, no state.
 */
export function buildGlobalSearchUrl({
  submittedQuery,
  submittedLocation,
  globalWorkType,
  globalEmploymentType,
  globalSalaryMin,
  globalSortBy,
  globalHideGhosts,
  globalPage,
}: GlobalSearchUrlParams): string {
  return `/search?q=${encodeURIComponent(submittedQuery)}&location=${encodeURIComponent(
    submittedLocation,
  )}&workType=${globalWorkType}&employmentType=${globalEmploymentType}&salaryMin=${globalSalaryMin}&sortBy=${globalSortBy}&hideGhosts=${globalHideGhosts}&page=${globalPage}&limit=10`;
}
